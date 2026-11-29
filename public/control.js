import { aircraftModelCode, cleanConfig, defaults, planeSizeFor } from './flight.js';
import { menuUrlMaxLength, normalizeMenuUrl } from './config.js';
import { flightLoggingEnabled, readFlightLog, setFlightLogging } from './diagnostics.js';
import { showMenu } from './menu.js';
import { createFlyover } from './flyover.js';
import { deployment } from './deployment.js';
import { loadSettings, parseRecord } from './settings-client.js';

const byId = id => document.getElementById(id);
const flyover = createFlyover(byId('stage'));
const fields = [...document.querySelectorAll('[data-setting]')];
const outputs = [...document.querySelectorAll('[data-output]')];
const publishButton = byId('save-settings');
const menuField = byId('menu-url');
const previewMenu = byId('preview-menu');
menuField.maxLength = menuUrlMaxLength;
const freezeButton = byId('freeze');
const typeSelect = byId('demo-aircraft');
const customType = byId('custom-aircraft');
const timestampFormat = new Intl.DateTimeFormat('en-AU', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Australia/Sydney'
});
const updateFormat = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney'
});
const publishStatus = byId('publish-status');

let draft = cleanConfig(defaults);
let published;
let conflict;
let saving = false;
let statusTimeout;

function setTime(element, stamp, placeholder, format = timestampFormat) {
  if (stamp) element.dateTime = stamp;
  else element.removeAttribute('datetime');
  element.textContent = stamp ? format.format(new Date(stamp)) : placeholder;
}

function status(message = '', { error = false, persistent = false } = {}) {
  clearTimeout(statusTimeout);
  if (publishStatus.textContent !== message) publishStatus.textContent = message;
  publishStatus.toggleAttribute('data-error', error);
  if (message && !persistent) statusTimeout = setTimeout(status, error ? 6000 : 3500);
}

function chosenModel() {
  return aircraftModelCode(typeSelect.value === 'other' ? customType.value : typeSelect.value);
}

function syncModelSize() {
  const type = chosenModel();
  const hasOverride = Object.hasOwn(draft.aircraftSizes, type);
  const size = planeSizeFor(draft, type);
  byId('custom-aircraft-label').hidden = typeSelect.value !== 'other';
  byId('plane-size-override').disabled = !type;
  byId('plane-size-override').checked = hasOverride;
  byId('silhouette-size').disabled = !hasOverride;
  byId('silhouette-size').value = size;
  byId('silhouette-size-value').textContent = size;
}

function syncDraft() {
  for (const field of fields) {
    const value = draft[field.dataset.setting];
    if (field.type === 'checkbox') field.checked = value;
    else if (field.type !== 'number' || field !== document.activeElement) field.value = value;
  }
  for (const output of outputs) output.textContent = draft[output.dataset.output];
  byId('flyitaly-key-hint').hidden = draft.flightProvider !== 'flyitalyadsb';
  if (document.activeElement !== menuField) showMenu(previewMenu, draft.menuUrl);
  flyover.setSettings(draft);
  syncModelSize();
}

function updateControls() {
  const dirty = published && JSON.stringify(draft) !== JSON.stringify(published.settings);
  publishButton.disabled = !dirty || saving || Boolean(conflict) || !menuField.validity.valid;
  byId('flight-controls').disabled = !published;
  byId('conflict').hidden = !conflict;
}

function syncMenuField(menuUrl = draft.menuUrl) {
  menuField.value = menuUrl;
  menuField.setCustomValidity('');
  byId('menu-url-error').hidden = true;
}

function stage(settings) {
  draft = cleanConfig(settings);
  syncDraft();
  updateControls();
  if (!saving && !conflict) {
    if (!publishButton.disabled) status('Unpublished changes.');
    else if (publishStatus.textContent === 'Unpublished changes.') status();
  }
}

function showPublished(record) {
  setTime(byId('settings-published'), record.publishedAt, 'Never', updateFormat);
}

async function initialize() {
  byId('retry-settings').hidden = true;
  status();
  try {
    published = await loadSettings();
    draft = published.settings;
    syncMenuField();
    showPublished(published);
    syncDraft();
    updateControls();
  } catch {
    status('Published settings are unavailable. Try again.', { error: true, persistent: true });
    byId('retry-settings').hidden = false;
  }
}

async function publish() {
  const submitted = draft;
  saving = true;
  updateControls();
  status('Publishing…', { persistent: true });
  try {
    const response = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRevision: published.revision, settings: submitted }),
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 409) {
      conflict = await parseRecord(response);
      showPublished(conflict);
      status('Another editor published while you were editing. Choose which settings to keep.', {
        error: true, persistent: true
      });
      return;
    }
    if (response.status === 429) {
      status('Too many publications. Try again in a minute. Your edits are still here.', { error: true });
      return;
    }
    if (!response.ok) throw new Error('Publication failed');
    published = await parseRecord(response);
    showPublished(published);
    if (draft === submitted) {
      draft = published.settings;
      syncDraft();
      status('Settings published.');
    } else {
      status('Settings published. Your newer edits are still a draft.');
    }
  } catch {
    status('Could not confirm publication. Your edits are still here.', { error: true });
  } finally {
    saving = false;
    updateControls();
  }
}

function resolveConflict(keepDraft) {
  published = conflict;
  conflict = null;
  if (!keepDraft) {
    draft = published.settings;
    syncMenuField();
  }
  syncDraft();
  updateControls();
  status(keepDraft && !publishButton.disabled
    ? 'Draft kept. Publish Changes to apply it.'
    : 'Using the latest published settings.');
}

menuField.addEventListener('input', () => {
  const menuUrl = normalizeMenuUrl(menuField.value, location.origin);
  menuField.setCustomValidity(menuUrl ? '' : 'Enter a valid HTTPS menu URL.');
  byId('menu-url-error').hidden = Boolean(menuUrl);
  if (menuUrl) stage({ ...draft, menuUrl });
  else updateControls();
});
menuField.addEventListener('blur', () => {
  if (menuField.validity.valid) {
    menuField.value = draft.menuUrl;
    showMenu(previewMenu, draft.menuUrl);
  }
});
byId('reset-menu-url').addEventListener('click', () => {
  syncMenuField(defaults.menuUrl);
  stage({ ...draft, menuUrl: defaults.menuUrl });
});

function setModelSize(size) {
  const type = chosenModel();
  if (!type) return;
  const aircraftSizes = { ...draft.aircraftSizes };
  if (size === null) delete aircraftSizes[type];
  else aircraftSizes[type] = size;
  stage({ ...draft, aircraftSizes });
}

for (const field of fields) {
  field.addEventListener('input', () => {
    if (!field.checkValidity()) return;
    const value = field.type === 'checkbox' ? field.checked :
      ['number', 'range'].includes(field.type) ? field.valueAsNumber : field.value;
    stage({ ...draft, [field.dataset.setting]: value });
  });
  if (field.type === 'number') field.addEventListener('blur', () => {
    field.value = draft[field.dataset.setting];
  });
}

function updateFreezeButton(frozen) {
  freezeButton.textContent = frozen ? 'Clear preview' : 'Freeze at centre';
  freezeButton.classList.toggle('primary', frozen);
}

function demo(arriving, freeze = false) {
  flyover.demo(arriving, chosenModel(), freeze);
  updateFreezeButton(freeze);
}

for (const field of [typeSelect, customType]) field.addEventListener('input', () => {
  syncModelSize();
  if (flyover.frozen) demo(true, true);
});
byId('plane-size-override').addEventListener('change', event => {
  setModelSize(event.target.checked ? planeSizeFor(draft, chosenModel()) : null);
});
byId('silhouette-size').addEventListener('input', event => setModelSize(event.target.valueAsNumber));
byId('demo-in').addEventListener('click', () => demo(true));
byId('demo-out').addEventListener('click', () => demo(false));
freezeButton.addEventListener('click', () => {
  if (flyover.frozen) {
    flyover.stop();
    updateFreezeButton(false);
  } else demo(true, true);
});

const logging = byId('flight-logging');
const loggingStatus = byId('flight-log-status');
const syncLogging = () => { logging.checked = flightLoggingEnabled(); };
syncLogging();
window.addEventListener('storage', syncLogging);
logging.addEventListener('change', () => {
  loggingStatus.hidden = setFlightLogging(logging.checked);
  loggingStatus.textContent = 'This browser could not save the logging preference.';
  syncLogging();
});
byId('export-log').addEventListener('click', () => {
  const entries = readFlightLog();
  loggingStatus.hidden = Boolean(entries.length);
  loggingStatus.textContent = 'No flights have been logged in this browser yet.';
  if (!entries.length) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'overhead-flight-log.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

byId('retry-settings').addEventListener('click', initialize);
byId('keep-edits').addEventListener('click', () => resolveConflict(true));
byId('use-published').addEventListener('click', () => resolveConflict(false));
publishButton.addEventListener('click', publish);
setTime(byId('site-updated'), deployment.builtAt, 'Unavailable');
byId('site-commit').textContent = deployment.commit?.slice(0, 8) || '';
byId('site-release').hidden = !deployment.commit;
syncMenuField();
syncDraft();

const workspace = document.querySelector('.workspace');
const sidebar = document.querySelector('.sidebar');
const preview = document.querySelector('.preview-area');
const previewHeading = preview.querySelector('.preview-heading');
const footer = document.querySelector('.release-footer');
const mobile = matchMedia('(max-width: 720px)');

function updatePreviewHeading() {
  if (!mobile.matches || sidebar.scrollTop <= 0) {
    preview.removeAttribute('data-compact');
  } else if (sidebar.scrollTop > 24 &&
      sidebar.scrollHeight - sidebar.clientHeight > previewHeading.offsetHeight) {
    preview.setAttribute('data-compact', '');
  }
}

function placeFooter() {
  if (mobile.matches) sidebar.append(footer);
  else workspace.after(footer);
  updatePreviewHeading();
}

new ResizeObserver(() => {
  preview.style.setProperty('--preview-heading-height', `${previewHeading.offsetHeight}px`);
}).observe(previewHeading);

sidebar.addEventListener('scroll', updatePreviewHeading, { passive: true });
mobile.addEventListener('change', placeFooter);
placeFooter();
initialize();
