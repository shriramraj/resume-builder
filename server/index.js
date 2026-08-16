import 'dotenv/config';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';
import multer from 'multer';

import { extractText } from './lib/extract.js';
import { parseResumeText } from './lib/heuristic.js';
import { isAIEnabled, structureResume, reviseResume } from './lib/ai.js';
import { renderPDF, closeBrowser } from './lib/pdf.js';
import { buildDocx } from './lib/docx.js';
import { findChrome } from './lib/chrome.js';
import { normalizeResume, normalizeSettings } from '../shared/schema.js';
import { resumeFilename } from '../shared/template.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

const app = express();
app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

// The browser imports the same schema and template modules the server uses.
app.use('/shared', express.static(path.join(root, 'shared'), { extensions: ['js'] }));
app.use(express.static(path.join(root, 'public')));

/* ------------------------------------------------------------------ */

app.get('/api/config', (req, res) => {
  res.json({
    aiEnabled: isAIEnabled(),
    pdfAvailable: Boolean(findChrome()),
  });
});

/**
 * Accepts a file upload or pasted text and returns structured resume data.
 * Uses Claude when a key is configured and falls back to the rules-based
 * parser otherwise, reporting which one ran so the UI can set expectations.
 */
app.post('/api/import', upload.single('file'), async (req, res) => {
  let text = '';
  let source = 'text';

  if (req.file) {
    text = await extractText(req.file.buffer, req.file.originalname, req.file.mimetype);
    source = req.file.originalname;
  } else if (typeof req.body?.text === 'string') {
    text = req.body.text.trim();
  }

  if (!text) {
    const err = new Error('No resume text found. Upload a PDF, DOCX or TXT file, or paste your resume.');
    err.status = 400;
    throw err;
  }

  if (isAIEnabled()) {
    const resume = await structureResume(text);
    res.json({ resume, method: 'ai', source, characters: text.length });
    return;
  }

  res.json({
    resume: parseResumeText(text),
    method: 'heuristic',
    source,
    characters: text.length,
  });
});

app.post('/api/revise', async (req, res) => {
  const result = await reviseResume({
    resume: req.body?.resume,
    instruction: req.body?.instruction,
    jobDescription: req.body?.jobDescription,
  });
  res.json(result);
});

app.post('/api/export/pdf', async (req, res) => {
  const resume = normalizeResume(req.body?.resume);
  const settings = normalizeSettings(req.body?.settings);
  const pdf = await renderPDF(resume, settings);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${resumeFilename(resume)}.pdf"`);
  res.send(pdf);
});

app.post('/api/export/docx', async (req, res) => {
  const resume = normalizeResume(req.body?.resume);
  const settings = normalizeSettings(req.body?.settings);
  const docx = await buildDocx(resume, settings);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${resumeFilename(resume)}.docx"`);
  res.send(docx);
});

/* ------------------------------------------------------------------ */

// eslint-disable-next-line no-unused-vars -- Express identifies error handlers by arity.
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  const message =
    err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
      ? 'That file is larger than 10MB. Try exporting a smaller PDF, or paste the text instead.'
      : err.message || 'Something went wrong.';
  res.status(status).json({ error: message });
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => {
  const ai = isAIEnabled() ? 'on (claude-opus-5)' : 'off — set ANTHROPIC_API_KEY in .env to enable';
  const pdf = findChrome() ? 'ready' : 'no Chrome found; DOCX export still works';
  console.log(`\n  Resume Builder running at http://localhost:${port}\n`);
  console.log(`  AI editing:  ${ai}`);
  console.log(`  PDF export:  ${pdf}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    server.close();
    await closeBrowser();
    process.exit(0);
  });
}
