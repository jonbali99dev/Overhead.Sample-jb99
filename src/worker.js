import { flightProviders } from '../public/config.js';
import { aircraftResponse } from './aircraft.js';
import { routeResponse } from './route.js';
import { settingsResponse } from './settings.js';

const fetchUpstream = (url, options) => globalThis.fetch(url, options);

function apiError(error, status, headers = {}) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function requireMethod(request, allowed, handler) {
  if (allowed.includes(request.method)) return handler();
  return apiError('Method not allowed', 405, { Allow: allowed.join(', ') });
}

async function cachedAircraft(url, env, context) {
  const provider = url.searchParams.get('provider') ?? flightProviders[0];
  if (!flightProviders.includes(provider)) return apiError('Unknown flight data provider', 400);
  const flyItaly = provider === 'flyitalyadsb';
  const apiKey = flyItaly ? env.FLYITALYADSB_API_KEY : env.ADSB_LOL_API_KEY;
  if (flyItaly && !apiKey) return aircraftResponse(fetchUpstream, apiKey, provider);
  const cache = globalThis.caches?.default;
  const cacheUrl = new URL('/api/aircraft', url.origin);
  cacheUrl.searchParams.set('provider', provider);
  const key = new Request(cacheUrl);
  if (cache) {
    const cached = await cache.match(key).catch(() => undefined);
    if (cached) return cached;
  }
  const response = await aircraftResponse(fetchUpstream, apiKey, provider);
  if (cache && context && response.ok) {
    context.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  }
  return response;
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);

    switch (url.pathname) {
      case '/api/settings':
        return requireMethod(request, ['GET', 'POST'], () => settingsResponse(request, env, url.origin));
      case '/api/aircraft':
        return requireMethod(request, ['GET'], () => cachedAircraft(url, env, context));
      case '/api/route':
        return requireMethod(request, ['GET'], () => routeResponse(url.searchParams, fetchUpstream, {
          apiKey: env.ADSB_LOL_API_KEY, useStandingRoutes: env.ADSBDB_FALLBACK === 'true'
        }));
      case '/':
      case '/control':
      case '/controls':
      case '/sample': {
        const file = url.pathname === '/' ? '/index.html' :
          url.pathname === '/sample' ? '/projector.html' : '/control.html';
        return env.ASSETS.fetch(new Request(new URL(file, url), request));
      }
      default:
        if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return apiError('API not found', 404);
        return env.ASSETS.fetch(request);
    }
  }
};
