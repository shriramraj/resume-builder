/** Prints the rendered resume HTML to PDF with headless Chrome. */

import puppeteer from 'puppeteer-core';
import { renderResumeHTML } from '../../shared/template.js';
import { normalizeSettings } from '../../shared/schema.js';
import { findChrome, CHROME_HELP } from './chrome.js';

let browserPromise = null;

async function getBrowser() {
  const existing = await browserPromise?.catch(() => null);
  if (existing?.connected) return existing;

  const executablePath = findChrome();
  if (!executablePath) {
    const err = new Error(CHROME_HELP);
    err.status = 503;
    throw err;
  }

  const args = ['--disable-dev-shm-usage', '--font-render-hinting=none'];
  // Chrome's sandbox can't start as root, which is the norm inside containers.
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    args.push('--no-sandbox', '--disable-setuid-sandbox');
  }

  browserPromise = puppeteer.launch({ executablePath, args, headless: true });
  return browserPromise;
}

export async function closeBrowser() {
  const browser = await browserPromise?.catch(() => null);
  browserPromise = null;
  if (browser?.connected) await browser.close().catch(() => {});
}

/**
 * @param {object} resume
 * @param {object} settings
 * @returns {Promise<Buffer>} PDF bytes
 */
export async function renderPDF(resume, settings) {
  const opts = normalizeSettings(settings);
  const html = renderResumeHTML(resume, opts);

  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
    // preferCSSPageSize honours the @page rule in the template, so page size and
    // margins come from the same stylesheet the preview uses.
    const bytes = await page.pdf({
      printBackground: true,
      preferCSSPageSize: true,
      format: opts.pageSize,
      timeout: 30000,
    });
    return Buffer.from(bytes);
  } finally {
    await page.close().catch(() => {});
  }
}
