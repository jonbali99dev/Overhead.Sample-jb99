import { readCached } from './settings-client.js';

const preferenceKey = 'overhead-sample-flight-logging';
const logKey = 'overhead-sample-flight-log';
const limit = 200;
const pending = [];
const diagnosticReasons = new Map();
const forceLogging = new URLSearchParams(location.search).get('diagnostics') === '1';
let mode = 'off';
let saveTimer;

export function flightLoggingEnabled() {
  return readCached(preferenceKey) === true;
}

export function setFlightLogging(value) {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readFlightLog() {
  const records = readCached(logKey);
  if (!Array.isArray(records)) return [];
  return records.slice(-limit).filter(item =>
    typeof item?.time === 'string' && typeof item.reason === 'string'
  ).map(({ time, reason, triggerSeconds, predictedPass }) =>
    ({ time, reason, triggerSeconds, predictedPass }));
}

function saveLog() {
  if (mode !== 'local' || !pending.length) return;
  try {
    localStorage.setItem(logKey, JSON.stringify([...readFlightLog(), ...pending].slice(-limit)));
    pending.length = 0;
  } catch {}
}

export function recordTracking(aircraft, reason, extra = {}) {
  if (mode === 'off') return;
  const key = aircraft.hex || 'feed';
  if (diagnosticReasons.get(key) === reason) return;
  diagnosticReasons.set(key, reason);
  pending.push({ time: new Date().toISOString(), reason, ...extra });
  if (pending.length > limit) pending.shift();
  if (diagnosticReasons.size > limit) diagnosticReasons.delete(diagnosticReasons.keys().next().value);
}

export function clearFeedDiagnostic() {
  diagnosticReasons.delete('feed');
}

function syncLogging() {
  const next = flightLoggingEnabled() ? 'local' : forceLogging ? 'memory' : 'off';
  if (next === mode) return;
  clearInterval(saveTimer);
  saveLog();
  pending.length = 0;
  diagnosticReasons.clear();
  mode = next;
  if (mode === 'off') {
    delete window.overheadDiagnostics;
    return;
  }
  const entries = () => (mode === 'local' ? [...readFlightLog(), ...pending] : pending)
    .slice(-limit).map(entry => ({ ...entry }));
  window.overheadDiagnostics = { entries, export: () => JSON.stringify(entries(), null, 2) };
  if (mode === 'local') saveTimer = setInterval(saveLog, 10000);
}

if (document.body.classList.contains('projector')) {
  // Older builds used this key for records with aircraft identifiers.
  try { localStorage.removeItem('overhead-sample-diagnostics'); } catch {}
  syncLogging();
  window.addEventListener('storage', event => {
    if (event.key === preferenceKey || event.key === null) syncLogging();
  });
  window.addEventListener('pagehide', saveLog);
}
