const DEFAULTS = Object.freeze({
  mode: 'mobile',
  theme: 'dark',
  muted: false,
  window: { width: 1180, height: 900, maximized: false },
});

function normalizePreferences(value) {
  const input = value && typeof value === 'object' ? value : {};
  const dimension = (value, min, fallback) =>
    Number.isInteger(value) && value >= min && value <= 5000 ? value : fallback;
  let shortcuts;
  try {
    shortcuts = require('./shortcuts.cjs').normalizeShortcuts(input.shortcuts);
  } catch {
    shortcuts = require('./shortcuts.cjs').normalizeShortcuts();
  }
  return {
    mode: ['mobile', 'desktop'].includes(input.mode) ? input.mode : DEFAULTS.mode,
    theme: ['dark', 'light', 'system'].includes(input.theme) ? input.theme : DEFAULTS.theme,
    muted: typeof input.muted === 'boolean' ? input.muted : DEFAULTS.muted,
    shortcuts,
    downloadDirectory:
      typeof input.downloadDirectory === 'string' && require('node:path').isAbsolute(input.downloadDirectory)
        ? input.downloadDirectory
        : '',
    pattern: typeof input.pattern === 'string' ? input.pattern.slice(0, 100) : '',
    startup: input.startup === 'last' ? 'last' : 'home',
    lastUrl: require('./policy.cjs').isTikTok(input.lastUrl) ? input.lastUrl : 'https://www.tiktok.com/',
    window: {
      width: dimension(input.window?.width, 800, DEFAULTS.window.width),
      height: dimension(input.window?.height, 640, DEFAULTS.window.height),
      maximized: input.window?.maximized === true,
    },
  };
}
module.exports = { DEFAULTS, normalizePreferences };
