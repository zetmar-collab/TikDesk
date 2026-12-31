const { randomUUID } = require('node:crypto');
const path = require('node:path');
const statuses = ['Pomysł', 'Gotowe', 'Zaplanowane', 'Opublikowane', 'Szablon'];
function plan(input, previous) {
  const field = (key, n) => (typeof input[key] === 'string' ? input[key].trim().slice(0, n) : '');
  const title = field('title', 100),
    status = input.status,
    date = field('date', 16);
  if (!title || !statuses.includes(status)) throw new Error('Podaj tytuł i status.');
  if (
    (status === 'Zaplanowane' && !date) ||
    (date && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(date) || !Number.isFinite(Date.parse(date))))
  )
    throw new Error('Wybierz datę i godzinę.');
  const file = field('file', 1024);
  if (file && (!path.isAbsolute(file) || !/[.](mp4|mov|webm|m4v)$/i.test(file)))
    throw new Error('Wybierz plik filmu.');
  return {
    id: previous?.id || randomUUID(),
    title,
    status,
    date,
    file,
    caption: field('caption', 5000),
    tags: field('tags', 1000),
    remind: input.remind === true,
    notified:
      previous?.date === date &&
      previous?.remind === input.remind &&
      previous?.status === status &&
      !!previous.notified,
  };
}
function due(row, now = Date.now()) {
  return (
    row.remind &&
    !row.notified &&
    !!row.date &&
    Date.parse(row.date) <= now &&
    !['Szablon', 'Opublikowane'].includes(row.status)
  );
}
function profileList(data) {
  return (
    Array.isArray(data?.rows) &&
    data.rows.some((row) => row?.id === data.active) &&
    data.rows.some((row) => row?.id === 'default') &&
    data.rows.every((row) => row && typeof row.name === 'string' && /^(default|[a-f0-9-]{36})$/.test(row.id))
  );
}
module.exports = { plan, due, profileList };
