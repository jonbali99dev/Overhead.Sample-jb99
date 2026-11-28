import { cleanConfig } from './config.js';

export function readCached(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

export async function parseRecord(response) {
  const value = await response.json();
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 || !value.settings ||
      (value.publishedAt !== null && !Number.isFinite(Date.parse(value.publishedAt)))) {
    throw new Error('Invalid settings response');
  }
  return { ...value, settings: cleanConfig(value.settings) };
}

export async function loadSettings(signal = AbortSignal.timeout(8000)) {
  const response = await fetch('/api/settings', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Settings unavailable');
  return parseRecord(response);
}
