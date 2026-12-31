const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

async function atomic(file, data) {
  const temp = file + '.' + randomUUID() + '.tmp';
  await fs.writeFile(temp, data, { flag: 'wx', flush: true });
  await fs.rename(temp, file);
}

class Store {
  constructor(root) {
    this.root = root;
    this.locked = new Set();
    this.messages = [];
    this.tail = Promise.resolve();
  }
  async read(name, fallback, valid) {
    const file = path.join(this.root, name);
    const parse = async (location) => {
      const data = JSON.parse(await fs.readFile(location, 'utf8'));
      if (!valid(data)) throw new SyntaxError('Błędna struktura');
      return data;
    };
    try {
      return await parse(file);
    } catch (error) {
      try {
        const backup = await parse(file + '.bak');
        if (error.code !== 'ENOENT') {
          if (!(error instanceof SyntaxError)) throw error;
          await fs.copyFile(file, file + '.damaged-' + randomUUID(), fs.constants.COPYFILE_EXCL);
        }
        await atomic(file, JSON.stringify(backup));
        this.messages.push('Odzyskano ' + name + ' z kopii zapasowej.');
        return backup;
      } catch (backupError) {
        if (error.code === 'ENOENT' && backupError.code === 'ENOENT') return fallback;
        this.locked.add(name);
        this.messages.push(
          'Nie można odczytać ' + name + '. Zapis zablokowany. Sprawdź plik i kopię .bak w katalogu profilu.',
        );
        return fallback;
      }
    }
  }
  save(name, value) {
    const data = JSON.stringify(value);
    this.tail = this.tail
      .catch(() => {})
      .then(async () => {
        if (this.locked.has(name)) throw new Error('Zablokowany zapis ' + name + '. Sprawdź kopię zapasową.');
        const file = path.join(this.root, name);
        let previous;
        try {
          previous = await fs.readFile(file, 'utf8');
          JSON.parse(previous);
        } catch (e) {
          if (e.code !== 'ENOENT') throw e;
        }
        if (previous !== data) {
          await atomic(file + '.bak', previous ?? data);
          await atomic(file, data);
        }
      });
    return this.tail;
  }
}
module.exports = { Store };
