import { defaults, normalizeMenuUrl } from './config.js';

export function showMenu(frame, value) {
  const url = normalizeMenuUrl(value, location.origin) ?? defaults.menuUrl;
  if (frame.getAttribute('src') !== url) frame.src = url;
}
