const { dialog } = require('electron');
const { isTikTok } = require('./policy.cjs');
const { kinds } = require('./permissions.cjs');
function applyPermissions(tikSession, permissions, getWindow, isResetting, smoke, broadcast) {
  tikSession.setPermissionCheckHandler((_wc, permission, origin, details) =>
    permission === 'fullscreen' ? isTikTok(origin) : permissions.allows(origin, permission, details),
  );
  tikSession.setPermissionRequestHandler(async (wc, permission, callback, details) => {
    const origin = details.requestingUrl || wc?.getURL() || '';
    const win = getWindow();
    if (isResetting() || !isTikTok(origin) || !['media', 'notifications', 'fullscreen'].includes(permission))
      return callback(false);
    if (permission === 'fullscreen') return callback(true);
    if (smoke || !win || win.isDestroyed()) return callback(false);
    const label = kinds(permission, details)
      .map((kind) => ({ camera: 'aparatu', microphone: 'mikrofonu', notifications: 'powiadomień' })[kind])
      .join(' i ');
    if (!label) return callback(false);
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        title: 'Uprawnienia TikToka',
        message: `Zezwolić ${new URL(origin).hostname} na dostęp do ${label}?`,
        buttons: ['Nie zezwalaj', 'Zezwól w tej sesji'],
        defaultId: 0,
        cancelId: 0,
      });
      if (isResetting() || wc?.isDestroyed()) return callback(false);
      if (response === 1) permissions.grant(origin, permission, details);
      broadcast();
      callback(response === 1);
    } catch {
      callback(false);
    }
  });
  tikSession.setDevicePermissionHandler(() => false);
}
module.exports = { applyPermissions };
