import { BrowserWindow } from 'electron';
import path from 'path';

let browserWindow: BrowserWindow | null = null;
let isOpen = false;

export function isBrowserOpen(): boolean {
  return isOpen && browserWindow !== null && !browserWindow.isDestroyed();
}

export function openBrowserWindow(): void {
  if (isBrowserOpen()) {
    browserWindow!.focus();
    return;
  }

  browserWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 600,
    minHeight: 400,
    title: 'Cloudy Browser',
    icon: path.join(__dirname, '../../../resources/icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'browserPreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
    show: false,
    backgroundColor: '#0d1117',
  });

  browserWindow.loadFile(path.join(__dirname, 'browser.html'));

  browserWindow.once('ready-to-show', () => browserWindow?.show());
  browserWindow.on('closed', () => {
    browserWindow = null;
    isOpen = false;
  });

  isOpen = true;
}

export function closeBrowserWindow(): void {
  if (browserWindow && !browserWindow.isDestroyed()) {
    browserWindow.close();
  }
  browserWindow = null;
  isOpen = false;
}
