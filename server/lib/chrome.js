/**
 * Finds a Chrome/Chromium binary to print PDFs with.
 *
 * PDF export drives a real browser so the download matches the preview exactly.
 * Rather than bundling a ~150MB browser, we reuse one that is almost certainly
 * already on the machine and fall back to a clear message if there isn't one.
 */

import fs from 'node:fs';
import path from 'node:path';

const LINUX = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  '/usr/bin/microsoft-edge',
];

const MAC = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
];

const WINDOWS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

/** Browsers installed by Playwright or Puppeteer, whose paths carry a build number. */
function downloadedBrowsers() {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.PUPPETEER_CACHE_DIR,
    path.join(process.env.HOME || '', '.cache', 'ms-playwright'),
    path.join(process.env.HOME || '', '.cache', 'puppeteer'),
  ].filter(Boolean);

  const found = [];
  for (const root of roots) {
    let entries;
    try {
      entries = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const entry of entries.sort().reverse()) {
      // Prefer full chromium over headless_shell: the shell build can't always
      // render the same font/layout stack, and the size difference is irrelevant here.
      if (!/^chromium|^chrome/i.test(entry)) continue;
      const dir = path.join(root, entry);
      for (const rel of [
        'chrome-linux/chrome',
        'chrome-linux64/chrome',
        'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-win/chrome.exe',
        'chrome-win64/chrome.exe',
        'chrome-linux/headless_shell',
      ]) {
        const candidate = path.join(dir, rel);
        if (fs.existsSync(candidate)) found.push(candidate);
      }
    }
  }
  return found;
}

let cached = null;

/** @returns {string|null} path to an executable, or null when none is installed */
export function findChrome() {
  if (cached && fs.existsSync(cached)) return cached;

  const explicit = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH;
  if (explicit) {
    if (!fs.existsSync(explicit)) {
      throw new Error(`CHROME_PATH points at "${explicit}", which does not exist.`);
    }
    cached = explicit;
    return cached;
  }

  const byPlatform = process.platform === 'darwin' ? MAC : process.platform === 'win32' ? WINDOWS : LINUX;
  for (const candidate of [...downloadedBrowsers(), ...byPlatform]) {
    if (fs.existsSync(candidate)) {
      cached = candidate;
      return cached;
    }
  }
  return null;
}

export const CHROME_HELP =
  'PDF export needs Chrome or Chromium. Install Google Chrome, or run ' +
  '`npx @puppeteer/browsers install chrome@stable` and set CHROME_PATH to the ' +
  'printed path. DOCX export works without it.';
