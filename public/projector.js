import { cleanConfig } from './config.js';
import { createFlyover } from './flyover.js';
import { clearFeedDiagnostic, recordTracking } from './diagnostics.js';
import { loadSettings, readCached } from './settings-client.js';
import { candidates } from './tracking.js';

const settingsKey = 'overhead-sample-published';
const cached = readCached(settingsKey);
let revision = Number.isSafeInteger(cached?.revision) ? cached.revision : -1;
let config = cleanConfig(cached?.settings);

const routes = new Map();
const pendingRoutes = new Set();
const seen = new Map();
const flyover = createFlyover(document.getElementById('stage'), { onMissingRoute: lookupRoute });
flyover.setSettings(config);

let feed = [];
let feedTime = 0;
let feedDelay;
let evaluateTimer;
let feedRequest;
let feedFailures = 0;
const quotaUntil = new Map();
let settingsTimer;
let settingsRequest;
let settingsFailures = 0;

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
  if (!config.live || document.hidden) return;
  feedFailures = 0;
  pollFlightFeed();
  evaluateTimer = setInterval(evaluateFlights, 1000);
}

function stopFlightTracking() {
  feedRequest?.abort();
  feedRequest = null;
  clearTimeout(feedDelay);
  clearInterval(evaluateTimer);
  feed = [];
  feedTime = 0;
}

function stopSettingsReads() {
  clearTimeout(settingsTimer);
  settingsRequest?.abort();
  settingsRequest = null;
}

async function refreshSettings() {
  stopSettingsReads();
  if (document.hidden) return;
  const controller = new AbortController();
  settingsRequest = controller;
  try {
    const record = await loadSettings(AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]));
    if (settingsRequest !== controller) return;
    if (record.revision > revision) {
      revision = record.revision;
      const providerChanged = config.flightProvider !== record.settings.flightProvider;
      const trackingChanged = providerChanged || config.live !== record.settings.live;
      config = record.settings;
      flyover.setSettings(config);
      try { localStorage.setItem(settingsKey, JSON.stringify(record)); } catch {}
      if (trackingChanged) {
        if (!config.live || providerChanged) flyover.stop();
        startFlightTracking();
      }
    }
    settingsFailures = 0;
  } catch {
    if (settingsRequest === controller) settingsFailures++;
  } finally {
    if (settingsRequest === controller) {
      settingsRequest = null;
      settingsTimer = setTimeout(refreshSettings, Math.min(120000, 30000 * 2 ** Math.min(settingsFailures, 2)));
    }
  }
}

function resume() {
  refreshSettings();
  startFlightTracking();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopSettingsReads();
    stopFlightTracking();
  } else resume();
});
window.addEventListener('online', resume);
window.addEventListener('pagehide', () => {
  stopSettingsReads();
  stopFlightTracking();
});
window.addEventListener('pageshow', event => { if (event.persisted) resume(); });
resume();
