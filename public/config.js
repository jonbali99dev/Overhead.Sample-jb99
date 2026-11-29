import { aircraftModelCode } from './model-code.js';
import { metresFromFeet } from './tracking.js';

export const venue = Object.freeze({ lat: -33.912661, lon: 151.166547 });
export const flightProviders = Object.freeze(['adsb.lol', 'flyitalyadsb']);
const displayFonts = {
  diatype: '"Diatype Variable", Arial, sans-serif',
  arial: 'Arial, Helvetica, sans-serif',
  georgia: 'Georgia, serif',
  mono: '"Courier New", monospace'
};

export function displayFontFor(settings) {
  return Object.hasOwn(displayFonts, settings.fontFamily) ? displayFonts[settings.fontFamily] : displayFonts.diatype;
}

const numericSettings = {
  radius: [0.2, 5, 0.9],
  offsetKm: [0, 5, 0],
  offsetBearing: [0, 360, 67.5],
  wallBearing: [0, 360, 67.5],
  altitudeMeters: [152.4, 4572, 1524],
  lead: [0, 60, 15],
  duration: [8, 45, 20],
  opacity: [0, 100, 80],
  blur: [0, 40, 10],
  thickness: [0, 100, 50],
  planeSize: [60, 150, 100],
  flightInfoScale: [40, 160, 100]
};
const categories = ['narrowbody', 'regional', 'widebody', 'jumbo', 'fourEngine', 'turboprop'];
const optionSettings = {
  crossingDirection: ['flight', 'heading'],
  flightProvider: flightProviders,
  fontFamily: ['auto', ...Object.keys(displayFonts)]
};
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const flightTimeFormat = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Sydney', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const validFlightTime = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export function withinFlightHours({ flightStart, flightEnd }, now = Date.now()) {
  const time = flightTimeFormat.format(now);
  if (flightStart === flightEnd) return true;
  if (flightStart < flightEnd) return time >= flightStart && time < flightEnd;
  return time >= flightStart || time < flightEnd;
}

export const menuUrlMaxLength = 2048;

export function normalizeMenuUrl(value, excludedOrigin) {
  if (typeof value !== 'string' || value.length > menuUrlMaxLength ||
      !/^https:\/\//i.test(value.trim())) return;
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && url.origin !== excludedOrigin && !url.username && !url.password && url.href.length <= menuUrlMaxLength) {
      return url.href;
    }
  } catch {
    // An invalid URL cannot be published or loaded in the projector.
  }
}

export const defaults = Object.freeze({
  ...venue,
  ...Object.fromEntries(Object.entries(numericSettings).map(([key, [, , value]]) => [key, value])),
  menuUrl: 'https://sampleroastery.cargo.site/',
  crossingDirection: 'flight',
  flightProvider: flightProviders[0],
  fontFamily: 'auto',
  planeSizes: Object.freeze({}),
  aircraftSizes: Object.freeze({}),
  flightStart: '05:00',
  flightEnd: '15:00',
  live: true
});

const sizeMaps = {
  planeSizes: key => categories.includes(key) ? key : '',
  aircraftSizes: aircraftModelCode
};

export function cleanConfig(raw = {}, excludedMenuOrigin) {
  const settings = { ...defaults };
  settings.menuUrl = normalizeMenuUrl(raw.menuUrl, excludedMenuOrigin) ?? defaults.menuUrl;
  for (const [key, [min, max]] of Object.entries(numericSettings)) {
    const value = key === 'altitudeMeters' && raw[key] === undefined ? metresFromFeet(raw.altitude) : raw[key];
    if (Number.isFinite(value)) settings[key] = clamp(value, min, max);
  }
  for (const [key, normalize] of Object.entries(sizeMaps)) {
    settings[key] = Object.fromEntries(Object.entries(raw[key] ?? {}).flatMap(([name, size]) => {
      const normalized = normalize(name);
      return normalized && Number.isFinite(size) ? [[normalized, clamp(size, 60, 150)]] : [];
    }));
  }
  for (const [key, options] of Object.entries(optionSettings)) {
    if (options.includes(raw[key])) settings[key] = raw[key];
  }
  for (const key of ['flightStart', 'flightEnd']) {
    if (validFlightTime(raw[key])) settings[key] = raw[key];
  }
  if (typeof raw.live === 'boolean') settings.live = raw.live;
  return settings;
}

export function validSettings(settings) {
  if (!isObject(settings)) return false;
  return Object.entries(settings).every(([key, value]) => {
    if (key === 'flightStart' || key === 'flightEnd') return validFlightTime(value);
    if (key === 'menuUrl') return Boolean(normalizeMenuUrl(value));
    if (Object.hasOwn(numericSettings, key)) return inRange(value, ...numericSettings[key]);
    if (Object.hasOwn(venue, key)) return value === venue[key];
    if (Object.hasOwn(sizeMaps, key)) {
      return isObject(value) && Object.entries(value).every(([name, size]) =>
        name.length > 0 && sizeMaps[key](name) === name && inRange(size, 60, 150));
    }
    if (Object.hasOwn(optionSettings, key)) return optionSettings[key].includes(value);
    return key === 'live' && typeof value === 'boolean';
  });
}
