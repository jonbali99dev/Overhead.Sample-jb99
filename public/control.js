import { aircraftModelCode, cleanConfig, defaults, planeSizeFor } from './flight.js';
import { menuUrlMaxLength, normalizeMenuUrl } from './config.js';
import { createFlyover } from './flyover.js';
import { deployment } from './deployment.js';
import { loadSettings, parseRecord } from './settings-client.js';

const byId = id => document.getElementById(id);
const flyover = createFlyover(byId('stage'));
const fields = [...document.querySelectorAll('[data-setting]')];
const outputs = [...document.querySelectorAll('[data-output]')];
const publishButton = byId('save-settings');
const menuField = byId('menu-url');
menuField.maxLength = menuUrlMaxLength;
const freezeButton = byId('freeze');
const typeSelect = byId('demo-aircraft');
const customType = byId('custom-aircraft');
const timestampFormat = new Intl.DateTimeFormat('en-AU', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Australia/Sydney'
});

let draft = cleanConfig(defaults);
let published;
let conflict;
let saving = false;

function setTime(element, stamp, placeholder) {
  if (stamp) element.dateTime = stamp;
  else element.removeAttribute('datetime');
  element.textContent = stamp ? timestampFormat.format(new Date(stamp)) : placeholder;
}

function status(message, error = false) {
  const element = byId('publish-status');
  element.textContent = message;
  element.toggleAttribute('data-error', error);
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
    status(publishButton.disabled ? 'Using published settings.' : 'Unpublished changes.');
  }
}

function showPublished(record) {
  setTime(byId('settings-published'), record.publishedAt, 'No settings published yet');
}

async function initialize() {
  byId('retry-settings').hidden = true;
  status('Loading published settings…');
  try {
    published = await loadSettings();
    draft = published.settings;
    syncMenuField();
    showPublished(published);
    syncDraft();
    updateControls();
    status('Adjust the flight settings or try a simulated flight.');
  } catch {
    status('Published settings are unavailable. Try again.', true);
    byId('retry-settings').hidden = false;
  }
}

async function publish() {
  const submitted = draft;
  saving = true;
  updateControls();
  status('Publishing…');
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
      status('Another editor published while you were editing. Choose which settings to keep.', true);
      return;
    }
    if (response.status === 429) {
      status('Too many publications. Try again in a minute. Your edits are still here.', true);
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
    status('Could not confirm publication. Your edits are still here.', true);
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
  const menuUrl = normalizeMenuUrl(menuField.value);
  menuField.setCustomValidity(menuUrl ? '' : 'Enter a valid HTTPS menu URL.');
  byId('menu-url-error').hidden = Boolean(menuUrl);
  if (menuUrl) stage({ ...draft, menuUrl });
  else updateControls();
});
menuField.addEventListener('blur', () => {
  if (menuField.validity.valid) menuField.value = draft.menuUrl;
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

function demo(arriving, freeze = false) {
  flyover.demo(arriving, chosenModel(), freeze);
  freezeButton.textContent = freeze ? 'Clear preview' : 'Freeze at centre';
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
    freezeButton.textContent = 'Freeze at centre';
  } else demo(true, true);
});

byId('retry-settings').addEventListener('click', initialize);
byId('keep-edits').addEventListener('click', () => resolveConflict(true));
byId('use-published').addEventListener('click', () => resolveConflict(false));
publishButton.addEventListener('click', publish);
setTime(byId('site-updated'), deployment.builtAt, 'Build time unavailable');
byId('site-commit').textContent = deployment.commit?.slice(0, 8) || '';
syncMenuField();
syncDraft();
initialize();
