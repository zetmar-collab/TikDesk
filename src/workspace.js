/* global command, showDialog, toast, latestState */
(() => {
  const el = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const field = (id) => /** @type {HTMLInputElement} */ (el(id));
  const modal = (id) => /** @type {HTMLDialogElement} */ (el(id));
  const click = (id, fn) => {
    el(id).onclick = fn;
  };
  const node = (type, text) => {
    const item = document.createElement(type);
    item.textContent = text;
    return item;
  };
  const button = (label, fn) => {
    const b = node('button', label);
    b.onclick = fn;
    return b;
  };
  const card = (title, body, ...actions) => {
    const entry = node('article', '');
    entry.className = 'record';
    const tools = node('div', '');
    tools.className = 'record-actions';
    tools.append(...actions);
    entry.append(node('strong', title), node('p', body), tools);
    return entry;
  };
  let bookmarkId,
    postId,
    month = new Date(),
    filter = '',
    state,
    signature;
  month.setDate(1);
  click('cinema', () => command('display', 'cinema'));
  click('mini', () => command('display', 'mini'));
  click('focus-mode', () => command('display', state.display === 'mini' ? 'cinema' : 'mini'));
  click('focus-mute', () => command('mute'));
  click('leave-focus', () => command('display', 'normal'));
  click('tiles', () => {
    const tiles = el('downloads-list').classList.toggle('tiles');
    el('tiles').textContent = tiles ? 'Lista' : 'Kafelki';
    if (tiles) command('thumbnails');
  });
  click('queue-again', () => command('queue-retry-all'));
  click('profile-open', () => showDialog('#profile-dialog'));
  el('new-profile').onsubmit = async (e) => {
    e.preventDefault();
    if ((await command('profile-add', field('profile-name').value)).ok) field('profile-name').value = '';
  };
  window.addEventListener('edit-bookmark', ({ detail: r }) => {
    bookmarkId = r.id;
    for (const k of ['title', 'folder', 'tags', 'note']) field('b-' + k).value = r[k] || '';
    field('b-favorite').checked = !!r.favorite;
    showDialog('#edit-dialog');
  });
  el('edit-form').onsubmit = async (e) => {
    e.preventDefault();
    const row = { id: bookmarkId, favorite: field('b-favorite').checked };
    for (const k of ['title', 'folder', 'tags', 'note']) row[k] = field('b-' + k).value;
    if ((await command('bookmark-edit', row)).ok) modal('edit-dialog').close();
  };
  const key = (date) =>
    [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
  function renderPlanner() {
    const rows = state.plans;
    el('month').textContent = month.toLocaleDateString('pl', { month: 'long', year: 'numeric' });
    const grid = el('calendar');
    grid.replaceChildren(...['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'].map((d) => node('span', d)));
    for (let i = 0; i < (month.getDay() + 6) % 7; i++) grid.append(node('span', ''));
    for (let d = 1; d <= new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(); d++) {
      const date = key(new Date(month.getFullYear(), month.getMonth(), d));
      const b = button(d, () => {
        filter = date;
        renderPlanner();
      });
      const count = rows.filter((r) => r.date.startsWith(date) && r.status !== 'Szablon').length;
      b.classList.toggle('today', date === key(new Date()));
      b.classList.toggle('selected', filter === date);
      b.title = date + ' • wpisy: ' + count;
      if (count) b.append(node('small', count));
      grid.append(b);
    }
    const selected = rows
      .filter(
        (r) =>
          !filter ||
          (filter === 'Szablon' ? r.status === filter : r.status !== 'Szablon' && r.date.startsWith(filter)),
      )
      .sort((a, b) => (a.date || 'z').localeCompare(b.date || 'z'));
    el('selection').textContent = (filter || 'Wszystkie wpisy') + ' · ' + selected.length;
    const posts = el('posts');
    posts.replaceChildren();
    if (!selected.length) posts.append(node('p', 'Brak wpisów. Dodaj pomysł lub wybierz inny dzień.'));
    for (const row of selected) {
      const actions = [
        button('Edytuj', () => openPost(row)),
        button(row.status === 'Szablon' ? 'Użyj szablonu' : 'Duplikuj', () =>
          openPost({ ...row, id: '', status: 'Pomysł', date: '', remind: false }),
        ),
        button('Kopiuj opis', () => copy(row.caption, row.tags)),
      ];
      if (row.file) actions.push(button('Folder', () => command('plan-folder', row.id)));
      actions.push(button('Usuń', () => command('plan-remove', row.id)));
      posts.append(
        card(
          row.title,
          [
            row.status,
            row.date.replace('T', ' '),
            row.remind && row.date && (row.notified ? 'Przypomniano' : '🔔'),
            row.file?.split(/[\\/]/).pop(),
            row.caption.slice(0, 100),
            row.tags,
          ]
            .filter(Boolean)
            .join(' · '),
          ...actions,
        ),
      );
    }
  }
  const combined = (caption, tags) => [caption.trim(), tags.trim()].filter(Boolean).join('\n\n');
  async function copy(caption, tags) {
    try {
      await navigator.clipboard.writeText(combined(caption, tags));
      toast('Skopiowano opis i hashtagi.');
    } catch {
      toast('Schowek jest niedostępny.');
    }
  }
  function count() {
    el('counter').textContent =
      'Liczba znaków z tagami • ' + [...combined(field('p-caption').value, field('p-tags').value)].length;
  }
  const fields = ['title', 'caption', 'tags', 'date', 'status'];
  function openPost(row = {}) {
    postId = row.id;
    for (const k of fields) field('p-' + k).value = row[k] || '';
    field('p-status').value = row.status || (filter === 'Szablon' ? 'Szablon' : 'Pomysł');
    if (!row.id && filter && filter !== 'Szablon') field('p-date').value = filter + 'T12:00';
    el('p-file').textContent = row.file || '';
    field('p-remind').checked = !!row.remind;
    count();
    showDialog('#post-dialog');
  }
  click('creator-open', () => {
    renderPlanner();
    showDialog('#creator-dialog');
  });
  click('new-post', () => openPost());
  click('all-posts', () => {
    filter = '';
    renderPlanner();
  });
  click('templates', () => {
    filter = 'Szablon';
    renderPlanner();
  });
  for (const [id, n] of [
    ['prev', -1],
    ['next', 1],
  ])
    click(id, () => {
      month.setMonth(month.getMonth() + Number(n));
      filter = '';
      renderPlanner();
    });
  click('studio', () => {
    modal('creator-dialog').close();
    command('navigate', 'upload');
  });
  click('pick-file', async () => {
    const result = await command('plan-file');
    if (result.file) el('p-file').textContent = result.file;
  });
  click('detach', () => {
    el('p-file').textContent = '';
  });
  click('copy-post', () => copy(field('p-caption').value, field('p-tags').value));
  el('p-caption').oninput = el('p-tags').oninput = count;
  el('post-form').onsubmit = async (e) => {
    e.preventDefault();
    const row = { id: postId, file: el('p-file').textContent, remind: field('p-remind').checked };
    for (const k of fields) row[k] = field('p-' + k).value;
    if (row.remind && !row.date) {
      toast('Wybierz termin przypomnienia.');
      return;
    }
    if ((await command('plan-save', row)).ok) {
      filter = row.status === 'Szablon' ? 'Szablon' : row.date.slice(0, 10);
      if (filter && filter !== 'Szablon') month = new Date(filter.slice(0, 7) + '-01T12:00');
      modal('post-dialog').close();
      renderPlanner();
    }
  };
  function update(data) {
    state = data;
    document.body.dataset.display = data.display;
    el('focus-bar').hidden = data.display === 'normal';
    el('focus-mute').textContent = data.muted ? 'Włącz dźwięk' : 'Wycisz';
    const next = JSON.stringify([data.profiles, data.plans]);
    if (signature === next) return;
    signature = next;
    const { rows, active } = data.profiles;
    el('current-profile').textContent = rows.find((r) => r.id === active).name;
    el('profile-list').replaceChildren(
      ...rows.map((r) =>
        card(
          r.name,
          r.id === active ? 'Aktywny profil' : '',
          ...(r.id === active ? [] : [button('Przełącz', () => command('profile-switch', r.id))]),
        ),
      ),
    );
    if (modal('creator-dialog').open) renderPlanner();
  }
  window.addEventListener('workspace-state', (e) => update(e.detail));
  if (latestState) update(latestState);
})();
