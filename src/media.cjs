const { BrowserWindow } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { bounded } = require('./async.cjs');

async function inspectFile(file, signal, parent) {
  const panel = new BrowserWindow({
    show: false,
    width: 440,
    height: 720,
    parent,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      partition: 'local-media',
    },
  });
  const wc = panel.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  try {
    await bounded(panel.loadFile(path.join(__dirname, 'media.html')), { signal });
    const result = await bounded(
      wc.executeJavaScript(`new Promise((resolve,reject)=>{
      const v=document.querySelector('video');
      v.onerror=()=>reject(new Error('Nie można odtworzyć filmu.'));
      v.requestVideoFrameCallback(()=>{
        if(!v.videoWidth || !Number.isFinite(v.duration) || v.duration<=0) return reject(new Error('Brak obrazu.'));
        const c=document.createElement('canvas');
        c.width=160; c.height=Math.min(300,Math.max(1,Math.round(160*v.videoHeight/v.videoWidth)));
        c.getContext('2d').drawImage(v,0,0,c.width,c.height);
        resolve({duration:v.duration,thumb:c.toDataURL('image/jpeg',0.72)});
        v.pause();v.currentTime=0;
      });
      v.src=${JSON.stringify(pathToFileURL(file).href)};
      v.onended=()=>setTimeout(()=>reject(new Error('Brak klatek.')),250);
      v.play().catch(reject);
    })`),
      { signal, timeoutMs: 20000 },
    );
    if (parent) {
      panel.show();
      return result;
    }
    panel.destroy();
    return result;
  } catch (error) {
    if (!panel.isDestroyed()) panel.destroy();
    signal?.throwIfAborted();
    throw new Error('Nie można odczytać klatki filmu. Sprawdź plik lub obsługę kodeka.', { cause: error });
  }
}
module.exports = { inspectFile };
