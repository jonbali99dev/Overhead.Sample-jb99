try { localStorage.removeItem("overhead-sample-diagnostics"); } catch {}

const enabled = new URLSearchParams(location.search).get("diagnostics") === "1";
const diagnostics = [];
const diagnosticReasons = new Map();
export function recordTracking(a, reason, extra = {}) {
  if (!enabled) return;
  const key = a.hex || "feed";
  if (diagnosticReasons.get(key) === reason) return;
  diagnosticReasons.set(key, reason);
  const entry = {
    time: new Date().toISOString(),
    reason,
    ...extra,
  };
  diagnostics.push(entry);
  if (diagnostics.length > 200) diagnostics.shift();
  if (diagnosticReasons.size > 200)
    diagnosticReasons.delete(diagnosticReasons.keys().next().value);
}
if (enabled) {
  window.overheadDiagnostics = {
    entries: () => diagnostics.map((entry) => ({ ...entry })),
    export: () => JSON.stringify(diagnostics, null, 2),
  };
}

export function clearFeedDiagnostic() {
  diagnosticReasons.delete("feed");
}
