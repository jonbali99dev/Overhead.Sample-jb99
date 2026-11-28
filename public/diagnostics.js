import { readCached } from "./settings-client.js";

const DIAGNOSTICS_KEY = "overhead-sample-diagnostics";
const stored = readCached(DIAGNOSTICS_KEY);
const diagnostics = Array.isArray(stored) ? stored.slice(-2000) : [];
function saveDiagnostics() {
  try {
    const saved = readCached(DIAGNOSTICS_KEY);
    const entries = [...(Array.isArray(saved) ? saved : []), ...diagnostics];
    const merged = [
      ...new Map(
        entries.map((entry) => [JSON.stringify(entry), entry]),
      ).values(),
    ]
      .sort((a, b) => String(a.time).localeCompare(String(b.time)))
      .slice(-2000);
    diagnostics.splice(0, diagnostics.length, ...merged);
    localStorage.setItem(DIAGNOSTICS_KEY, JSON.stringify(diagnostics));
  } catch {}
}
const diagnosticReasons = new Map();
function recordTracking(a, reason, extra = {}) {
  const key = a.hex || "feed";
  if (diagnosticReasons.get(key) === reason) return;
  diagnosticReasons.set(key, reason);
  const entry = {
    time: new Date().toISOString(),
    hex: a.hex,
    callsign: a.flight?.trim(),
    reason,
    ...extra,
  };
  diagnostics.push(entry);
  if (diagnostics.length > 2000) diagnostics.shift();
  if (diagnosticReasons.size > 2000)
    diagnosticReasons.delete(diagnosticReasons.keys().next().value);
}
// Read/export bounded diagnostics from the display's browser console.
window.overheadDiagnostics = {
  entries: () => diagnostics.map((entry) => ({ ...entry })),
  export: () => JSON.stringify(diagnostics, null, 2),
};

if (document.body.classList.contains("projector")) {
  setInterval(saveDiagnostics, 10000);
  window.addEventListener("pagehide", saveDiagnostics);
}

export { recordTracking };
export function clearFeedDiagnostic() {
  diagnosticReasons.delete("feed");
}
