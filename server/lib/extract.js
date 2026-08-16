/** Pulls plain text out of an uploaded resume (PDF, DOCX, TXT/MD). */

import mammoth from 'mammoth';

/** Collapses the runaway blank lines and stray whitespace typical of PDF extraction. */
function tidy(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    // Word uses tabs for right-aligned columns; make them ordinary whitespace
    // so a trailing date reads as part of the line.
    .replace(/\t/g, '  ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractPdf(buffer) {
  // The legacy build is the one that runs outside a browser.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    disableFontFace: true,
    // Without a worker thread pdf.js runs inline, which is what we want on the server.
    useWorkerFetch: false,
  });
  const doc = await task.promise;

  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();

    // pdf.js emits positioned glyph runs, not lines. Group runs by their
    // baseline so a two-column layout doesn't collapse into one run-on line.
    const lines = [];
    let current = null;
    for (const item of content.items) {
      if (typeof item.str !== 'string') continue;
      const y = Math.round(item.transform[5]);
      if (!current || Math.abs(current.y - y) > 2) {
        current = { y, parts: [] };
        lines.push(current);
      }
      current.parts.push(item.str);
      if (item.hasEOL) current = null;
    }

    pages.push(lines.map((l) => l.parts.join('').trim()).filter(Boolean).join('\n'));
    page.cleanup();
  }
  await task.destroy();
  return pages.join('\n\n');
}

async function extractDocx(buffer) {
  const { value } = await mammoth.extractRawText({ buffer });
  return value;
}

/**
 * @param {Buffer} buffer   file contents
 * @param {string} filename original name, used to pick a parser
 * @param {string} mimetype reported content type, used as a fallback signal
 * @returns {Promise<string>} plain text
 */
export async function extractText(buffer, filename = '', mimetype = '') {
  const ext = String(filename).toLowerCase().split('.').pop();
  const isPdf = ext === 'pdf' || mimetype === 'application/pdf' || buffer.subarray(0, 4).toString('latin1') === '%PDF';
  const isDocx =
    ext === 'docx' ||
    mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (isPdf) return tidy(await extractPdf(buffer));
  if (isDocx) return tidy(await extractDocx(buffer));
  if (ext === 'doc') {
    throw new Error('Legacy .doc files are not supported. Save as .docx or PDF and try again.');
  }
  if (ext === 'txt' || ext === 'md' || ext === 'markdown' || mimetype.startsWith('text/')) {
    return tidy(buffer.toString('utf8'));
  }
  // Unknown extension: if it decodes as sensible text, take it.
  const asText = buffer.toString('utf8');
  if (asText.includes('�')) {
    throw new Error(`Could not read "${filename}". Upload a PDF, DOCX, or plain-text file.`);
  }
  return tidy(asText);
}
