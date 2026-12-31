const $ = (selector) => document.querySelector(selector);
let toastTimer;
let latestState;
let settingsDirty = false;
let shortcutsDirty = false;
function toast(text) {
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (dialog) {
    let notice = /** @type {HTMLElement} */ (dialog.querySelector('.dialog-notice'));
    if (!notice) {
      notice = document.createElement('p');
      notice.className = 'dialog-notice';
      notice.setAttribute('role', 'status');
      dialog.append(notice);
    }
    notice.textContent = text;
    notice.hidden = false;
    $('#toast').hidden = true;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      notice.hidden = true;
    }, 6000);
    return;
  }
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('#toast').hidden = true;
  }, 4000);
}
async function command(name, value) {
  try {
    const result = await window.tikdesk.command(name, value);
    if (!result.ok) toast(result.error);
    return result;
  } catch {
    toast('Nie udało się wykonać polecenia. Spróbuj ponownie.');
    return { ok: false };
  }
}
window.tikdesk.onState((packet) => {
  const state = { ...latestState, notice: undefined, ...packet };
  const busyChanged = !!latestState?.download !== !!state.download;
  latestState = state;
  window.dispatchEvent(new CustomEvent('workspace-state', { detail: state }));
  document.documentElement.dataset.theme = state.effectiveTheme;
  $('#theme').value = state.theme;
  $('#mode-mobile').classList.toggle('selected', state.mode === 'mobile');
  $('#mode-desktop').classList.toggle('selected', state.mode === 'desktop');
  $('#mode-mobile').setAttribute('aria-pressed', state.mode === 'mobile');
  $('#mode-desktop').setAttribute('aria-pressed', state.mode === 'desktop');
  $('#back').disabled = !state.canGoBack;
  $('#forward').disabled = !state.canGoForward;
  $('#error').hidden = !state.error;
  $('#error-text').textContent = state.error;
  const downloading = Boolean(state.download);
  $('#download').disabled = downloading || state.loading || Boolean(state.error);
  $('#download').textContent = !downloading
    ? '↓ Pobierz'
    : ['preparing', 'connecting'].includes(state.download.phase)
      ? 'Łączenie…'
      : state.download.phase === 'validating'
        ? 'Sprawdzanie…'
        : state.download.percent === null
          ? 'Pobieranie…'
          : `${state.download.percent}%`;
  $('#cancel-download').hidden = !downloading;
  $('#download-status').hidden = !state.downloadMessage;
  $('#download-status').textContent = state.downloadMessage || '';
  $('#mute').textContent = state.muted ? '♩' : '♪';
  $('#mute').setAttribute('aria-pressed', state.muted);
  $('#mute').title = state.muted ? 'Włącz dźwięk' : 'Wycisz';
  $('#mute').setAttribute('aria-label', $('#mute').title);
  $('#status').textContent = state.error
    ? 'Brak połączenia · Spróbuj ponownie'
    : state.loading
      ? 'Ładowanie TikToka…'
      : `${new URL(state.url).hostname} · ${state.mode === 'mobile' ? 'Widok telefonu' : 'Widok WWW'}`;
  for (const button of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.nav'))) {
    const route = button.dataset.route;
    const pathname = new URL(state.url).pathname;
    button.classList.toggle(
      'active',
      route === 'home'
        ? pathname === '/'
        : route === 'live'
          ? pathname.startsWith('/live')
          : route === 'login'
            ? /^\/(login|auth|passport)(\/|$)/.test(pathname)
            : pathname.includes('/upload'),
    );
  }
  if (state.notice) toast(state.notice);
  $('#app-version').textContent = state.version || '';
  $('#sidebar-version').textContent = state.version || '';
  if (!settingsDirty) $('#startup').value = state.startup || 'home';
  $('#download-directory').textContent = state.downloadDirectory || 'Domyślny folder Pobrane systemu Windows';
  $('#update-message').textContent = state.updateMessage || '';
  $('#open-releases').hidden = !state.updateAvailable;
  if (packet.downloads || busyChanged) renderDownloads(state.downloads || [], downloading);
  if (packet.bookmarks) renderBookmarks(state.bookmarks || []);
  if (packet.queue || busyChanged) renderQueue(state.queue || { paused: true, rows: [] });
  if (packet.permissions) renderPermissions(state.permissions || []);
  if (packet.shortcuts) renderShortcuts(state.shortcuts || {});
  for (const [id, label] of Object.entries({
    back: 'Wstecz',
    forward: 'Dalej',
    home: 'Ekran główny',
    reload: 'Odśwież',
    fullscreen: 'Pełny ekran',
  }))
    $(`#${id}`).title = `${label} (${state.shortcuts?.[id] || 'bez skrótu'})`;
  if (state.diagnosticReport) $('#diagnostics-report').value = state.diagnosticReport;
  if (Number.isFinite(state.cacheBytes))
    $('#cache-size').textContent = `Pamięć podręczna: ${(state.cacheBytes / 1024 ** 2).toFixed(1)} MB`;
});
for (const button of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-route]')))
  button.addEventListener('click', (event) => {
    event.preventDefault();
    command('navigate', button.dataset.route);
  });
for (const name of ['back', 'forward', 'reload', 'mute', 'fullscreen', 'browser', 'reset'])
  $(`#${name}`).addEventListener('click', () => command(name));
$('#copy').addEventListener('click', () => command('copy-link'));
$('#download').addEventListener('click', () => command('download'));
$('#cancel-download').addEventListener('click', () => command('cancel-download'));
$('#retry').addEventListener('click', () => command('reload'));
$('#error-browser').addEventListener('click', () => command('browser'));
$('#mode-mobile').addEventListener('click', () => command('mode', 'mobile'));
$('#mode-desktop').addEventListener('click', () => command('mode', 'desktop'));
$('#theme').addEventListener('change', () => command('theme', $('#theme').value));
async function showDialog(id) {
  // Native child views are above the shell. Main process hides the web view for dialogs.
  await command('dialog', true);
  $(id).showModal();
}
$('#help-open').addEventListener('click', () => showDialog('#help-dialog'));
$('#address').addEventListener('click', () => {
  $('#link-error').textContent = '';
  showDialog('#link-dialog');
});
$('#downloads-open').addEventListener('click', () => {
  showDialog('#downloads-dialog');
  command('libraries-refresh');
});
$('#bookmarks-open').addEventListener('click', () => showDialog('#bookmarks-dialog'));
$('#settings-open').addEventListener('click', () => {
  settingsDirty = false;
  shortcutsDirty = false;
  renderShortcuts(latestState?.shortcuts || {});
  $('#pattern').value = latestState?.pattern || '';
  $('#startup').value = latestState?.startup || 'home';
  showDialog('#settings-dialog');
});
$('#startup').addEventListener('change', () => {
  settingsDirty = true;
});
$('#settings-save').addEventListener('click', async () => {
  if ((await command('settings-save', { startup: $('#startup').value, pattern: $('#pattern').value })).ok) {
    settingsDirty = false;
    toast('Ustawienia zapisane.');
  }
});
$('#directory-choose').addEventListener('click', () => command('download-directory'));
$('#bookmark-add').addEventListener('click', () => command('bookmark-add'));
$('#updates-check').addEventListener('click', async () => {
  $('#updates-check').disabled = true;
  try {
    await command('check-updates');
  } finally {
    $('#updates-check').disabled = false;
  }
});
$('#open-releases').addEventListener('click', () => command('open-releases'));
for (const button of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-close]')))
  button.addEventListener('click', () => $(`#${button.dataset.close}`).close());
for (const dialog of document.querySelectorAll('dialog'))
  dialog.addEventListener('close', () => command('dialog', Boolean(document.querySelector('dialog[open]'))));
for (const name of [
  'downloads-clear',
  'queue-add',
  'queue-start',
  'queue-pause',
  'bookmark-video',
  'bookmark-import',
  'bookmark-export',
  'privacy-refresh',
  'cache-clear',
  'diagnostics-copy',
])
  $(`#${name}`).addEventListener('click', () => command(name));
$('#downloads-refresh').addEventListener('click', () => command('libraries-refresh'));
$('#diagnostics-open').addEventListener('click', async () => {
  await command('diagnostics');
  showDialog('#diagnostics-dialog');
});
$('#shortcuts-save').addEventListener('click', async () => {
  const values = Object.fromEntries(
    [.../** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('[data-shortcut]'))].map(
      (input) => [input.dataset.shortcut, input.value],
    ),
  );
  if ((await command('shortcuts-save', values)).ok) shortcutsDirty = false;
});
$('#shortcuts-reset').addEventListener('click', async () => {
  shortcutsDirty = false;
  await command('shortcuts-reset');
});
for (const id of ['downloads-search', 'downloads-filter', 'downloads-sort'])
  $(`#${id}`).addEventListener('input', () => {
    if (latestState) renderDownloads(latestState.downloads || [], Boolean(latestState.download));
  });
for (const id of ['bookmarks-search', 'bookmarks-sort', 'collection'])
  $(`#${id}`).addEventListener('input', () => {
    if (latestState) renderBookmarks(latestState.bookmarks || []);
  });
$('#link-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const result = await command('open-link', $('#link-input').value);
  if (result.ok) $('#link-dialog').close();
  else $('#link-error').textContent = result.error;
});
window.tikdesk.onProgress((row) => {
  if (!latestState?.download) return;
  const current = latestState.downloads.find((r) => r.id === row.id);
  if (!current) return;
  Object.assign(current, row);
  $('#download').textContent = row.percent === null ? 'Pobieranie…' : row.percent + '%';
  const node = [...$('#downloads-list').children].find((el) => el.dataset.id === row.id);
  if (node)
    node.children[1].textContent =
      'Pobieranie · ' + (row.percent === null ? (row.bytes / 1048576).toFixed(1) + ' MB' : row.percent + '%');
});
command('state');

function action(label, name, id, closeId) {
  const button = document.createElement('button');
  button.textContent = label;
  button.addEventListener('click', async () => {
    if (closeId) {
      $(closeId).close();
      await command('dialog', false);
    }
    await command(name, id);
  });
  return button;
}
function renderDownloads(rows, busy) {
  const query = $('#downloads-search').value.toLocaleLowerCase('pl');
  const filter = $('#downloads-filter').value;
  const sort = $('#downloads-sort').value;
  rows = rows.filter(
    (row) =>
      `${row.filename} ${row.pageUrl} ${row.author || ''} ${row.title || ''}`
        .toLocaleLowerCase('pl')
        .includes(query) &&
      (filter === 'all' || (filter === 'missing' ? row.missing : row.status === filter)),
  );
  rows = [...rows].sort((a, b) =>
    sort === 'name'
      ? a.filename.localeCompare(b.filename, 'pl')
      : (sort === 'oldest' ? 1 : -1) * String(a.createdAt).localeCompare(String(b.createdAt)),
  );
  const list = $('#downloads-list');
  const existing = new Map(
    [...list.querySelectorAll('.record')].map((element) => [element.dataset.id, element]),
  );
  if (!rows.length) {
    list.textContent = 'Brak pasujących pobrań.';
    return;
  }
  if (!existing.size) list.replaceChildren();
  const labels = {
    connecting: 'Łączenie z serwerem',
    saving: 'Pobieranie',
    validating: 'Sprawdzanie MP4',
    completed: 'Zapisano',
    failed: 'Nieudane',
    cancelled: 'Anulowano',
    interrupted: 'Przerwane',
  };
  for (const [index, row] of rows.entries()) {
    let element = existing.get(row.id);
    if (!element) {
      element = document.createElement('article');
      element.className = 'record';
      element.dataset.id = row.id;
      const title = document.createElement('strong');
      const status = document.createElement('p');
      const location = document.createElement('p');
      location.className = 'path-label';
      const buttons = document.createElement('div');
      buttons.className = 'record-actions';
      element.append(title, status, location, buttons);
      list.append(element);
    }
    element.children[0].textContent = row.filename;
    if (row.thumb && !element.querySelector('img')) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = row.thumb;
      element.append(img);
    }
    element.classList.toggle('has-thumb', !!row.thumb);
    element.children[1].textContent = `${row.missing ? 'Brak pliku na dysku' : labels[row.status] || row.status}${row.status === 'saving' && row.percent !== null ? ` · ${row.percent}%` : ''}${row.error ? ` · ${row.error}` : ''}`;
    element.children[2].textContent = [
      row.author && '@' + row.author,
      row.title,
      row.duration && Math.round(row.duration) + ' s',
      row.bytes && (row.bytes / 1048576).toFixed(2) + ' MB',
      row.filePath,
    ]
      .filter(Boolean)
      .join(' · ');
    if (list.children[index] !== element) list.insertBefore(element, list.children[index] || null);
    const signature = `${row.status}|${busy}|${row.missing}|${row.temporary}`;
    if (element.dataset.actions !== signature) {
      element.dataset.actions = signature;
      const buttons = element.children[3];
      buttons.replaceChildren();
      if (row.status === 'completed' && !row.missing)
        buttons.append(
          action('Podgląd', 'preview', row.id),
          action('Otwórz', 'download-open', row.id),
          action('Pokaż w folderze', 'download-folder', row.id),
        );
      else if (['failed', 'cancelled', 'interrupted'].includes(row.status)) {
        const retry = action('Spróbuj ponownie', 'download-retry', row.id, '#downloads-dialog');
        retry.disabled = busy;
        buttons.append(retry);
      }
      if (!['connecting', 'saving', 'validating'].includes(row.status)) {
        buttons.append(action('Usuń wpis…', 'download-remove', row.id));
        if (row.temporary) buttons.append(action('Usuń częściowy plik…', 'download-cleanup', row.id));
      }
    }
    existing.delete(row.id);
  }
  for (const element of existing.values()) element.remove();
}
function renderBookmarks(rows) {
  const query = $('#bookmarks-search').value.toLocaleLowerCase('pl');
  const collection = $('#collection');
  const current = collection.value;
  const folders = [...new Set(rows.map((r) => r.folder).filter(Boolean))].sort();
  if (collection.dataset.signature !== JSON.stringify(folders)) {
    collection.dataset.signature = JSON.stringify(folders);
    collection.replaceChildren(
      new Option('Wszystkie kolekcje', ''),
      new Option('★ Ulubione', '*'),
      ...folders.map((f) => new Option(f, '=' + f)),
    );
    $('#folders').replaceChildren(...folders.map((f) => new Option(f, f)));
    collection.value = current;
    if (collection.selectedIndex < 0) collection.value = '';
  }
  rows = rows.filter(
    (row) =>
      !collection.value ||
      (collection.value === '*' ? row.favorite : row.folder === collection.value.slice(1)),
  );
  rows = rows.filter((row) =>
    `${row.title} ${row.url} ${row.tags || ''} ${row.note || ''} ${row.folder || ''}`
      .toLocaleLowerCase('pl')
      .includes(query),
  );
  if ($('#bookmarks-sort').value === 'name')
    rows = [...rows].sort((a, b) => a.title.localeCompare(b.title, 'pl'));
  const list = $('#bookmarks-list');
  const signature = JSON.stringify(rows);
  if (list.dataset.signature === signature) return;
  list.dataset.signature = signature;
  list.replaceChildren();
  if (!rows.length) {
    list.textContent = 'Brak pasujących zakładek.';
    return;
  }
  for (const row of rows) {
    const element = document.createElement('article');
    element.className = 'record';
    const title = document.createElement('strong');
    title.textContent = (row.favorite ? '★ ' : '') + row.title;
    const url = document.createElement('p');
    url.className = 'path-label';
    url.textContent = [row.folder, row.tags, row.note, row.url].filter(Boolean).join(' · ');
    const buttons = document.createElement('div');
    buttons.className = 'record-actions';
    const edit = document.createElement('button');
    edit.textContent = 'Edytuj';
    edit.onclick = () => window.dispatchEvent(new CustomEvent('edit-bookmark', { detail: row }));
    buttons.append(
      edit,
      action('Otwórz', 'bookmark-open', row.id, '#bookmarks-dialog'),
      action('Usuń zakładkę', 'bookmark-remove', row.id),
    );
    element.append(title, url, buttons);
    list.append(element);
  }
}

function renderQueue(queue) {
  $('#queue-status').textContent =
    (queue.message || '') +
    ' ' +
    `${queue.paused ? 'Wstrzymana' : 'Uruchomiona'} · oczekuje: ${queue.rows.filter((row) => row.status === 'queued').length}`;
  $('#queue-start').disabled = !queue.paused || Boolean(latestState?.download);
  $('#queue-pause').disabled = queue.paused;
  const list = $('#queue-list');
  const signature = JSON.stringify(queue);
  if (list.dataset.signature === signature) return;
  list.dataset.signature = signature;
  list.replaceChildren();
  for (const row of queue.rows) {
    const element = document.createElement('article');
    element.className = 'record';
    const title = document.createElement('strong');
    title.textContent = row.filePath.split(/[\\/]/).pop();
    const description = document.createElement('p');
    description.textContent = `${{ queued: 'Oczekuje', running: 'W toku', completed: 'Zapisano', failed: 'Nieudane', cancelled: 'Anulowano' }[row.status] || row.status}${row.error ? ` · ${row.error}` : ''}`;
    const buttons = document.createElement('div');
    buttons.className = 'record-actions';
    if (['queued', 'running'].includes(row.status))
      buttons.append(action('Anuluj zadanie', 'queue-cancel', row.id));
    if (row.status === 'queued')
      buttons.append(action('↑ Wyżej', 'queue-up', row.id), action('↓ Niżej', 'queue-down', row.id));
    if (['failed', 'cancelled'].includes(row.status)) buttons.append(action('Ponów', 'queue-retry', row.id));
    if (row.status !== 'running') buttons.append(action('Usuń z kolejki', 'queue-remove', row.id));
    element.append(title, description, buttons);
    list.append(element);
  }
}
function renderPermissions(rows) {
  const list = $('#permissions-list');
  const signature = JSON.stringify(rows);
  if (list.dataset.signature === signature) return;
  list.dataset.signature = signature;
  list.replaceChildren();
  if (!rows.length) {
    list.textContent = 'Nie udzielono żadnych zgód w tej sesji.';
    return;
  }
  for (const row of rows) {
    const item = document.createElement('article');
    item.className = 'record';
    const description = document.createElement('p');
    description.textContent = `${row.origin}: ${{ camera: 'Aparat', microphone: 'Mikrofon', notifications: 'Powiadomienia' }[row.kind]}`;
    item.append(description, action('Cofnij zgodę', 'permission-revoke', row.id));
    list.append(item);
  }
}
function renderShortcuts(values) {
  const container = $('#shortcuts-fields');
  for (const [name, value] of Object.entries(values)) {
    let input = container.querySelector(`[data-shortcut="${name}"]`);
    if (!input) {
      const label = document.createElement('label');
      label.textContent = {
        reload: 'Odśwież',
        fullscreen: 'Pełny ekran',
        back: 'Wstecz',
        forward: 'Dalej',
        home: 'Ekran główny',
      }[name];
      input = document.createElement('input');
      input.dataset.shortcut = name;
      input.maxLength = 100;
      input.addEventListener('input', () => {
        shortcutsDirty = true;
      });
      label.append(input);
      container.append(label);
    }
    if (!shortcutsDirty) input.value = value;
  }
}
