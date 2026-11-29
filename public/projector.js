import { cleanConfig, withinFlightHours } from './config.js';
import { createFlyover } from './flyover.js';
import { clearFeedDiagnostic, recordTracking } from './diagnostics.js';
import { loadSettings, readCached } from './settings-client.js';
import { showMenu } from './menu.js';
import { candidates } from './tracking.js';

const settingsKey = 'overhead-sample-published';
const cached = readCached(settingsKey);
const cachedRevision = Number.isSafeInteger(cached?.revision) ? cached.revision : -1;
// Revision zero represents the defaults from the installed version.
let config = cleanConfig(cachedRevision > 0 ? cached.settings : undefined);

const routes = new Map();
const pendingRoutes = new Set();
const seen = new Map();
const flyover = createFlyover(document.getElementById('stage'), { onMissingRoute: lookupRoute });
flyover.setSettings(config);

let feed = [];
let feedTime = 0;
let feedDelay;
let evaluateTimer;
let trackingActive = false;
let feedRequest;
let feedFailures = 0;
const quotaUntil = new Map();
let settingsLoaded = false;

async function lookupRoute(aircraft) {
  if (config.flightProvider !== 'adsb.lol') return;
  const key = aircraft.flight?.trim();
  if (!key || pendingRoutes.has(key)) return;
  const existing = routes.get(key);
  if (existing && Date.now() - existing.time < (existing.value ? 600000 : 20000)) return;

  pendingRoutes.add(key);
  let value = null;
  try {
    const params = new URLSearchParams({ callsign: key, lat: aircraft.lat, lon: aircraft.lon });
    const response = await fetch(`/api/route?${params}`, { signal: AbortSignal.timeout(9000) });
    if (response.ok) value = (await response.json()).route || null;
  } catch {
    // The flight can still display its callsign and model.
  } finally {
    pendingRoutes.delete(key);
  }
  routes.delete(key);
  routes.set(key, { time: Date.now(), value });
  if (routes.size > 256) routes.delete(routes.keys().next().value);
  if (value && config.flightProvider === 'adsb.lol') flyover.setRoute(aircraft, value);
}

function retryDelay(header) {
  const seconds = Number(header);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(delay) ? Math.max(10000, delay) : 120000;
}

async function pollFlightFeed() {
  if (!withinFlightHours(config)) return;
  const provider = config.flightProvider;
  const remaining = (quotaUntil.get(provider) ?? 0) - Date.now();
  if (remaining > 0) {
    feedDelay = setTimeout(pollFlightFeed, Math.min(remaining, 86400000));
    return;
  }
  const controller = new AbortController();
  feedRequest = controller;
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    const endpoint = provider === 'flyitalyadsb' ? '/api/aircraft?provider=flyitalyadsb' : '/api/aircraft';
    const response = await fetch(endpoint, { signal });
    if (feedRequest !== controller) return;
    if (response.status === 429) {
      quotaUntil.set(provider, Date.now() + retryDelay(response.headers.get('Retry-After')));
    }
    if (!response.ok) throw new Error('Flight feed unavailable');
    const data = await response.json();
    if (feedRequest !== controller) return;
    if (!Array.isArray(data.aircraft) || !Number.isFinite(data.observedAt) ||
        Math.abs(Date.now() - data.observedAt) > 25000) throw new Error('Invalid flight feed');
    feed = data.aircraft;
    feedTime = data.observedAt;
    feedFailures = 0;
    if (provider === 'adsb.lol') {
      candidates(feed.map(aircraft => ({ ...aircraft, observedAt: feedTime })), { ...config, lead: 90 })
        .filter(aircraft => !seen.has(aircraft.hex) || Date.now() - seen.get(aircraft.hex) > 1800000)
        .slice(0, 3).forEach(lookupRoute);
    }
  } catch {
    if (feedRequest !== controller) return;
    feed = [];
    feedTime = 0;
    feedFailures++;
  } finally {
    if (feedRequest === controller) {
      feedRequest = null;
      feedDelay = setTimeout(pollFlightFeed, Math.min(120000, 10000 * 2 ** Math.min(feedFailures, 4)));
    }
  }
}

function evaluateFlights() {
  const now = Date.now();
  if (now - feedTime > 25000) {
    recordTracking({}, 'feed-stale-or-unavailable');
    return;
  }
  clearFeedDiagnostic();
  for (const [hex, time] of seen) if (now - time > 1800000) seen.delete(hex);
  const eligible = candidates(feed.map(aircraft => ({ ...aircraft, observedAt: feedTime })), {
    ...config, lead: Math.min(config.lead, config.duration / 2)
  }, now, recordTracking);
  for (const aircraft of eligible) {
    if (seen.has(aircraft.hex)) {
      recordTracking(aircraft, 'already-displayed');
      continue;
    }
    if (!flyover.canStart()) {
      recordTracking(aircraft, 'waiting-for-animation-centre', { triggerSeconds: aircraft.triggerSeconds });
      break;
    }
    seen.set(aircraft.hex, now);
    const cachedRoute = routes.get(aircraft.flight?.trim());
    const route = config.flightProvider === 'flyitalyadsb' ? aircraft.route ?? null :
      cachedRoute && now - cachedRoute.time < 600000 ? cachedRoute.value : null;
    flyover.fly(aircraft, route);
    recordTracking(aircraft, 'displayed', {
      triggerSeconds: aircraft.triggerSeconds,
      predictedPass: new Date(now + aircraft.triggerSeconds * 1000).toISOString()
    });
    break;
  }
}

function startFlightTracking() {
  stopFlightTracking();
  if (!settingsLoaded || !config.live || document.hidden) return;
  updateFlightTracking();
  evaluateTimer = setInterval(updateFlightTracking, 1000);
}

function updateFlightTracking() {
  const duringHours = withinFlightHours(config);
  if (duringHours !== trackingActive) {
    trackingActive = duringHours;
    if (duringHours) {
      feedFailures = 0;
      pollFlightFeed();
    } else {
      stopFlightFeed();
    }
  }
  if (trackingActive) evaluateFlights();
}

function stopFlightTracking() {
  clearInterval(evaluateTimer);
  trackingActive = false;
  stopFlightFeed();
}

function stopFlightFeed() {
  feedRequest?.abort();
  feedRequest = null;
  clearTimeout(feedDelay);
  feed = [];
  feedTime = 0;
}

async function initialize() {
  try {
    const record = await loadSettings();
    if (record.revision >= cachedRevision) {
      config = record.settings;
      flyover.setSettings(config);
      try { localStorage.setItem(settingsKey, JSON.stringify(record)); } catch {}
    }
  } catch {
    // Keep the last confirmed settings if the read fails.
  }
  showMenu(document.getElementById('projector-menu'), config.menuUrl);
  settingsLoaded = true;
  startFlightTracking();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopFlightTracking();
  else startFlightTracking();
});
window.addEventListener('online', startFlightTracking);
window.addEventListener('pagehide', stopFlightTracking);
window.addEventListener('pageshow', event => { if (event.persisted) startFlightTracking(); });
initialize();
