const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

let mainWindow;
let backupDirectory = null;
const backupConfigPath = () => path.join(app.getPath('userData'), 'backup-location.json');

async function loadBackupLocation() {
  try {
    const config = JSON.parse(await fs.readFile(backupConfigPath(), 'utf8'));
    if (typeof config.directory === 'string') backupDirectory = config.directory;
  } catch { backupDirectory = null; }
}

ipcMain.handle('backup:get-directory', async () => backupDirectory);
ipcMain.handle('backup:choose-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'اختر مجلد حفظ النسخ التلقائية',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  backupDirectory = result.filePaths[0];
  await fs.mkdir(backupDirectory, { recursive: true });
  await fs.writeFile(backupConfigPath(), JSON.stringify({ directory: backupDirectory }, null, 2), 'utf8');
  return { canceled: false, directory: backupDirectory };
});
ipcMain.handle('backup:write', async (_event, jsonText) => {
  if (!backupDirectory) return { ok: false, reason: 'no-directory' };
  if (typeof jsonText !== 'string' || jsonText.length > 25 * 1024 * 1024) {
    return { ok: false, reason: 'invalid-data' };
  }
  // Validate the backup before creating a new, never-overwritten archive file.
  JSON.parse(jsonText);
  await fs.mkdir(backupDirectory, { recursive: true });

  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const baseName = `Daftari-Backup-${datePart}-${timePart}`;

  // If two backups happen in the same second, append a counter instead of overwriting.
  let destination = path.join(backupDirectory, `${baseName}.json`);
  let suffix = 2;
  while (true) {
    try {
      await fs.access(destination);
      destination = path.join(backupDirectory, `${baseName}-${suffix++}.json`);
    } catch {
      break;
    }
  }

  const temporary = `${destination}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temporary, jsonText, { encoding: 'utf8', flag: 'wx' });
    await fs.rename(temporary, destination);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return { ok: true, filePath: destination };
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1050,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f4f8fb',
    title: 'دفتري برو - دفتر الديون والحسابات الآجلة',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.daftari.pro');
  Menu.setApplicationMenu(null);
  await loadBackupLocation();
  createWindow();

  // Native Save dialog for user-requested JSON/CSV exports.
  mainWindow.webContents.session.on('will-download', (_event, item) => {
    const suggested = item.getFilename() || 'daftari-export';
    dialog.showSaveDialog(mainWindow, {
      title: 'حفظ الملف',
      defaultPath: path.join(app.getPath('documents'), suggested),
      buttonLabel: 'حفظ'
    }).then(({ canceled, filePath }) => {
      if (canceled || !filePath) { item.cancel(); return; }
      item.setSavePath(filePath);
    }).catch(() => item.cancel());
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
