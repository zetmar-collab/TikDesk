const { dialog, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { plan } = require('./creator.cjs');
async function plannerCommand(command, value, { win, plans, updatePlans, confirm, reminders }) {
  switch (command) {
    case 'plan-file': {
      const selection = await dialog.showOpenDialog(win, {
        properties: ['openFile'],
        filters: [{ name: 'Film', extensions: ['mp4', 'mov', 'webm', 'm4v'] }],
      });
      return { ok: true, file: selection.filePaths[0] };
    }
    case 'plan-folder': {
      const row = plans.find((r) => r.id === value);
      if (!row?.file || !path.isAbsolute(row.file) || !(await fs.stat(row.file)).isFile())
        throw new Error('Nie znaleziono filmu.');
      shell.showItemInFolder(row.file);
      break;
    }
    case 'plan-save':
      await updatePlans((rows) => {
        const current = rows.find((r) => r.id === value.id);
        const item = plan(value, current);
        return [item, ...rows.filter((r) => r.id !== item.id)];
      });
      reminders();
      break;
    case 'plan-remove':
      if (await confirm('Usunąć wpis planera?', 'Plik wideo pozostanie na dysku.'))
        await updatePlans((rows) => rows.filter((r) => r.id !== value));
      break;

    default:
      throw new Error('Nieznane polecenie planera.');
  }
  return { ok: true };
}
module.exports = { plannerCommand };
