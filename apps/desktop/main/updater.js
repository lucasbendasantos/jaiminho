'use strict';
// Atualização: instalador (NSIS) baixa e instala sozinho via electron-updater (Releases do GitHub);
// versão portátil e Linux/Mac só avisam que há versão nova (não dá para trocar o próprio executável).
const { app, ipcMain, shell, net } = require('electron');
const fs = require('fs');
const path = require('path');

const REPO = 'lucasbendasantos/jaiminho';
const RELEASES = `https://github.com/${REPO}/releases/latest`;
const prefFile = () => path.join(app.getPath('userData'), 'updates.json');
const readPrefs = () => { try { return { auto: true, ...JSON.parse(fs.readFileSync(prefFile(), 'utf8')) }; } catch { return { auto: true }; } };
const writePrefs = (p) => { try { fs.writeFileSync(prefFile(), JSON.stringify(p)); } catch { /* ignore */ } };

const log = (m) => { try { fs.appendFileSync(path.join(app.getPath('userData'), 'updater.log'), `${new Date().toISOString()} ${m}\n`); } catch { /* ignore */ } };

/** Novidades da versão: corpo do Release no GitHub, em texto simples. */
async function notesFor(version) {
  try {
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/tags/v${String(version).replace(/^v/, '')}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Jaiminho' } });
    if (!r.ok) return '';
    const j = await r.json();
    return String(j.body || '').replace(/\r/g, '').replace(/[*_`#>]/g, '').trim().slice(0, 4000);
  } catch (e) { log(`notas: ${e.message}`); return ''; }
}

/** "1.1.10" > "1.1.9". Ignora pré-versões (tag com "-"). */
function newer(a, b) {
  const pa = String(a).replace(/^v/, '').split('-')[0].split('.').map(Number), pb = String(b).replace(/^v/, '').split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) { const x = pa[i] || 0, y = pb[i] || 0; if (x !== y) return x > y; }
  return false;
}

let send = () => {}; let updater = null; let ready = null; let busy = false; let downloading = false;
const isPortable = () => !!process.env.PORTABLE_EXECUTABLE_FILE;
const canSelfUpdate = () => app.isPackaged && process.platform === 'win32' && !isPortable();

function loadUpdater() {
  if (updater) return updater;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = false; autoUpdater.autoInstallOnAppQuit = true; autoUpdater.allowPrerelease = false;
    autoUpdater.on('update-available', async (i) => { log(`disponível ${i.version}`); send({ type: 'update:available', version: i.version, auto: true, notes: await notesFor(i.version) }); });
    autoUpdater.on('download-progress', (p) => send({ type: 'update:progress', percent: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', (i) => { log(`baixada ${i.version}`); ready = i.version; send({ type: 'update:ready', version: i.version }); });
    autoUpdater.on('error', (e) => { const m = String((e && e.message) || e).split('\n')[0]; log(`erro: ${m}`); if (downloading) { downloading = false; send({ type: 'update:error', message: m }); } });
    updater = autoUpdater;
  } catch (e) { updater = null; }
  return updater;
}

/** Só avisa: consulta o último Release e compara a versão. */
async function checkNotice() {
  const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Jaiminho' } });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  const j = await r.json();
  if (j.prerelease || j.draft) return null;
  return newer(j.tag_name, app.getVersion()) ? { version: String(j.tag_name).replace(/^v/, ''), url: j.html_url || RELEASES } : null;
}

async function check({ manual = false } = {}) {
  if (!app.isPackaged) { if (manual) send({ type: 'update:none', dev: true }); return { dev: true }; }
  if (busy) { if (manual) send({ type: 'update:checking' }); return { busy: true }; }
  busy = true;
  try {
    if (ready) { send({ type: 'update:ready', version: ready }); return { ready }; }
    if (canSelfUpdate() && loadUpdater()) {
      const r = await updater.checkForUpdates();
      const v = r && r.updateInfo && r.updateInfo.version;
      if (!v || !newer(v, app.getVersion())) { if (manual) send({ type: 'update:none' }); }
      return { version: v };
    }
    const n = await checkNotice();
    if (n) send({ type: 'update:available', version: n.version, url: n.url, auto: false, notes: await notesFor(n.version) });
    else if (manual) send({ type: 'update:none' });
    return n || {};
  } catch (e) {
    log(`verificação falhou: ${String((e && e.message) || e).split('\n')[0]}`);
    if (manual) send({ type: 'update:error', message: String((e && e.message) || e).split('\n')[0] });
    return { error: String(e && e.message || e) };
  } finally { busy = false; }
}

function init(sendEvent) {
  send = sendEvent;
  ipcMain.handle('update:check', () => check({ manual: true }));
  ipcMain.handle('update:download', async () => { if (!updater || downloading) return false; downloading = true; log('download iniciado'); try { await updater.downloadUpdate(); } catch (e) { /* o evento 'error' avisa */ } downloading = false; return true; });
  ipcMain.handle('update:install', () => { if (updater && ready) { app.isQuitting = true; updater.quitAndInstall(false, true); return true; } return false; });
  ipcMain.handle('update:open', (_e, url) => { shell.openExternal(/^https:\/\/github\.com\/lucasbendasantos\/jaiminho\//.test(String(url)) ? url : RELEASES); return true; });
  ipcMain.handle('update:prefs', (_e, p) => { if (p && typeof p.auto === 'boolean') writePrefs({ ...readPrefs(), auto: p.auto }); return readPrefs(); });
  if (readPrefs().auto) { setTimeout(() => { check(); }, 15000); setInterval(() => { if (readPrefs().auto && !downloading) check(); }, 3 * 60 * 60 * 1000); }
}

module.exports = { init, check, newer, readPrefs, writePrefs, canSelfUpdate };
