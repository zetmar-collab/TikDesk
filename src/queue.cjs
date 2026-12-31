const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isTikTok } = require('./policy.cjs');
class DownloadQueue {
  constructor({
    capacity = () => true,
    retryDelay = 1500,
    run,
    cancel = () => {},
    persist = async (_rows) => {},
    onChange = (_state) => {},
  }) {
    this.tail = Promise.resolve();
    this.capacity = capacity;
    this.retryDelay = retryDelay;
    this.message = '';
    this.run = run;
    this.cancelTransfer = cancel;
    this.persist = persist;
    this.onChange = onChange;
    this.rows = [];
    this.paused = true;
    this.active = null;
    this.pumping = false;
  }
  restore(rows) {
    this.rows = (Array.isArray(rows) ? rows : [])
      .filter(
        (row) =>
          row &&
          /^[a-f0-9-]{36}$/.test(row.id) &&
          /^\d{5,30}$/.test(row.videoId) &&
          isTikTok(row.pageUrl) &&
          typeof row.filePath === 'string' &&
          path.isAbsolute(row.filePath) &&
          path.extname(row.filePath).toLowerCase() === '.mp4',
      )
      .slice(0, 50)
      .map((row) => ({
        id: row.id,
        videoId: row.videoId,
        pageUrl: row.pageUrl,
        filePath: row.filePath,
        status: ['completed', 'failed', 'cancelled'].includes(row.status) ? row.status : 'queued',
        error: typeof row.error === 'string' ? row.error.slice(0, 300) : '',
        createdAt: row.createdAt,
      }));
  }
  snapshot() {
    return {
      message: this.message,
      paused: this.paused,
      rows: this.rows.map((row) => ({ ...row })),
      active: this.active?.row.id || null,
    };
  }
  emit() {
    this.onChange(this.snapshot());
  }
  change(fn) {
    const operation = this.tail.then(async () => {
      const before = this.rows.map((row) => [row, { ...row }]);
      try {
        const result = fn();
        await this.persist(this.rows.map((row) => ({ ...row })));
        this.emit();
        return result;
      } catch (error) {
        this.rows = before.map(([row, old]) => Object.assign(row, old));
        this.paused = true;
        this.message = error.message;
        this.emit();
        throw error;
      }
    });
    this.tail = operation.catch(() => {});
    return operation;
  }
  async add({ videoId, pageUrl, filePath }) {
    const added = await this.change(() => {
      if (this.rows.length >= 50) throw new Error('Kolejka ma 50 wpisów. Usuń zakończone pozycje.');
      if (
        !/^\d{5,30}$/.test(videoId) ||
        !isTikTok(pageUrl) ||
        !path.isAbsolute(filePath) ||
        path.extname(filePath).toLowerCase() !== '.mp4'
      )
        throw new Error('Nieprawidłowe zadanie kolejki.');
      if (
        this.rows.some(
          (row) =>
            ['queued', 'running'].includes(row.status) &&
            row.filePath.toLowerCase() === filePath.toLowerCase(),
        )
      )
        throw new Error('Ten plik jest już celem innego zadania.');
      const row = {
        id: randomUUID(),
        videoId,
        pageUrl,
        filePath,
        status: 'queued',
        error: '',
        createdAt: new Date().toISOString(),
      };
      this.rows.push(row);
      return row;
    });
    if (!this.paused) void this.pump();
    return added;
  }
  async setPaused(value) {
    this.paused = value;
    this.message = '';
    this.emit();
    if (!value) void this.pump();
  }
  async cancel(id) {
    if (this.active?.row.id === id) {
      this.active.controller.abort(new Error('Zadanie anulowane.'));
      this.cancelTransfer();
    }
    await this.change(() => {
      const row = this.rows.find((r) => r.id === id);
      if (row && ['queued', 'running'].includes(row.status)) row.status = 'cancelled';
    });
  }
  remove(id) {
    return this.change(() => {
      if (this.active?.row.id === id) throw new Error('Najpierw anuluj aktywne zadanie.');
      this.rows = this.rows.filter((row) => row.id !== id);
    });
  }
  move(id, delta) {
    return this.change(() => {
      const pending = this.rows.filter((r) => r.status === 'queued');
      const i = pending.findIndex((r) => r.id === id);
      if (i < 0 || !pending[i + delta]) return;
      const a = this.rows.indexOf(pending[i]),
        b = this.rows.indexOf(pending[i + delta]);
      [this.rows[a], this.rows[b]] = [this.rows[b], this.rows[a]];
    });
  }
  async retry(id) {
    await this.change(() => {
      for (const row of this.rows) {
        if (id ? row.id !== id || !['failed', 'cancelled'].includes(row.status) : row.status !== 'failed')
          continue;
        if (
          this.rows.some(
            (r) =>
              ['running', 'queued'].includes(r.status) &&
              r.filePath.toLowerCase() === row.filePath.toLowerCase(),
          )
        )
          throw new Error('Plik jest już w kolejce.');
        row.status = 'queued';
        row.error = '';
      }
    });
    if (!this.paused) void this.pump();
  }
  async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!this.paused) {
        await this.tail;
        const row = this.rows.find((r) => r.status === 'queued');
        if (!row || this.paused) break;
        if (!this.capacity()) {
          this.message = 'Historia pełna. Usuń starsze wpisy i naciśnij Start.';
          break;
        }
        const controller = new AbortController();
        this.active = { row, controller };
        await this.change(() => {
          row.status = 'running';
          row.error = '';
        });
        let result;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            controller.signal.throwIfAborted();
            result = await this.run({ ...row }, controller.signal);
          } catch (error) {
            result = {
              status: controller.signal.aborted ? 'cancelled' : 'failed',
              error: error.message,
              transient:
                /ERR_(INTERNET_DISCONNECTED|CONNECTION_RESET|TIMED_OUT|NAME_NOT_RESOLVED)|TIMEOUT/.test(
                  error.code + ' ' + error.message,
                ),
            };
          }
          if (
            result.status !== 'failed' ||
            !result.transient ||
            result.storageError ||
            this.paused ||
            !this.capacity() ||
            attempt === 2
          )
            break;
          row.error = 'Ponawianie próby ' + (attempt + 2) + '/3';
          this.emit();
          await require('node:timers/promises')
            .setTimeout(this.retryDelay * (attempt + 1), undefined, { signal: controller.signal })
            .catch(() => {});
          if (this.paused || !this.capacity()) break;
        }
        await this.change(() => {
          row.status =
            controller.signal.aborted && result.status !== 'completed' ? 'cancelled' : result.status;
          row.error = result.error || '';
          if (result.filePath) row.filePath = result.filePath;
          if (result.storageError) {
            this.message = row.error;
            this.paused = true;
          }
        });
        this.active = null;
      }
    } catch (error) {
      this.message = 'Wstrzymano kolejkę. ' + error.message;
      if (this.active?.row.status === 'running') this.active.row.status = 'failed';
    } finally {
      this.active = null;
      this.paused = true;
      this.pumping = false;
      this.emit();
    }
  }
}
module.exports = { DownloadQueue };
