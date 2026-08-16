# Resume Builder

Bring in the resume you already have, tell Claude what you want changed in plain English, and download the result as a PDF or a Word document.

```
import (PDF/DOCX/paste)  →  edit by hand or ask Claude  →  download PDF / DOCX
```

The preview you see while editing is rendered by the same code that produces the PDF, so the download is what was on screen — no surprises at the printer.

## Quick start

```bash
npm install
cp .env.example .env     # optional: add your Anthropic API key
npm start                # http://localhost:3000
```

The first screen asks for your current resume. Upload a PDF or DOCX, or paste the text. If you just want to look around, use **File → Load sample resume**.

## What you can do

**Import.** Upload a PDF, DOCX, TXT, or Markdown file, or paste text. With an API key, Claude reads it into structured fields, preserving your own wording. Without one, a rules-based parser does its best — check the fields afterwards.

**Ask for changes.** Describe what you want in the *Ask Claude* panel:

> *"Cut this to one page and lead every bullet with the result."*
> *"Rewrite the summary as a two-sentence pitch."*
> *"Proofread the whole thing and make the date formats consistent."*

Claude returns the revised resume plus a list of exactly what it changed, so you can see the edits rather than diffing two documents by eye. One click undoes the whole revision.

**Tailor to a posting.** Paste a job description and Claude re-emphasises the experience you already have that matches it, adopting the posting's terminology where it genuinely describes your work.

**Edit by hand.** Every field is directly editable, with add/remove/reorder on each entry. The preview updates as you type.

**Design.** Three templates (Classic, Modern, Compact), an accent colour, text size, line spacing, section spacing, page margins, US Letter or A4, plus section reordering and renaming.

**Export.** PDF for sending out, DOCX when an employer or job portal asks for Word. The `.docx` is a real Word document — editable text, actual bullet lists, working hyperlinks — not an image or a wrapped PDF.

**Save your work.** The current resume is kept in your browser's local storage, so a refresh doesn't lose it. `File → Save resume data (.json)` writes a file you can re-open later or keep in version control.

## Claude will not invent things for you

The system prompt is explicit that Claude may change *how* something is said but never *what is claimed*. It will not add employers, job titles, dates, degrees, certifications, or metrics that aren't in your resume. Ask it to "add five years of Kubernetes" and it will do the parts it legitimately can, leave the rest alone, and tell you why in its note.

This is deliberate. A resume that overstates your record is a problem for you, not for the tool that wrote it.

## Configuration

All optional — see `.env.example`.

| Variable | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Turns on AI import and editing. Without it the app still runs; the *Ask Claude* panel explains what's missing. |
| `PORT` | Port to listen on. Defaults to `3000`. |
| `CHROME_PATH` | Only needed if PDF export can't find a browser by itself. |

**PDF export needs Chrome or Chromium.** The app looks for one already on your machine — Chrome, Chromium, Edge, or a copy installed by Playwright or Puppeteer — rather than downloading its own. If none is found, PDF export reports that clearly and DOCX export keeps working. To install one:

```bash
npx @puppeteer/browsers install chrome@stable   # then set CHROME_PATH to the printed path
```

## Where your data goes

The app runs entirely on your machine and has no database. Resume data lives in your browser and in whatever `.json` files you save.

The one exception is the AI features: when you import a resume or ask for changes, that resume text is sent to the Anthropic API. If you would rather it never left the machine, leave `ANTHROPIC_API_KEY` unset — importing falls back to the local parser and everything else works unchanged.

## Project layout

```
shared/          imported by both the server and the browser
  schema.js        resume shape, normalisation, JSON Schema for Claude
  template.js      resume → HTML; drives the preview and the PDF
  sample.js        the sample resume
server/
  index.js         Express routes
  lib/ai.js        Claude: import parsing and instruction-driven edits
  lib/extract.js   PDF/DOCX/text → plain text
  lib/heuristic.js rules-based parser used when there's no API key
  lib/pdf.js       HTML → PDF via headless Chrome
  lib/docx.js      resume → Word document
  lib/chrome.js    locates a browser to print with
public/          the single-page editor (no build step)
```

There is no bundler and no framework. `shared/` is plain ES modules served straight to the browser and imported directly by Node, which is what keeps the preview and the PDF in sync — they call the same function.

## API

Handy if you want to script exports.

| Endpoint | Body | Returns |
| --- | --- | --- |
| `GET /api/config` | — | `{ aiEnabled, pdfAvailable }` |
| `POST /api/import` | multipart `file`, or `{ text }` | `{ resume, method: "ai" \| "heuristic" }` |
| `POST /api/revise` | `{ resume, instruction, jobDescription? }` | `{ resume, changes[], note }` |
| `POST /api/export/pdf` | `{ resume, settings }` | `application/pdf` |
| `POST /api/export/docx` | `{ resume, settings }` | `.docx` |

```bash
curl -X POST localhost:3000/api/export/pdf \
  -H 'Content-Type: application/json' \
  -d @my-resume.json --output resume.pdf
```

## Requirements

Node 18.17 or newer.
