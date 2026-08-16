/**
 * Renders a resume document to a standalone HTML page.
 *
 * The same output is used for the on-screen preview (in an iframe) and for the
 * PDF export (printed by headless Chromium), which is what keeps the download
 * identical to what the editor shows.
 */

import { normalizeResume, normalizeSettings } from './schema.js';

const PAGE = {
  Letter: { width: 8.5, height: 11 },
  A4: { width: 8.27, height: 11.69 },
};

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Full URL for an href, given a value that may be a bare domain or a handle. */
function href(value, kind) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^mailto:|^tel:/i.test(v)) return v;
  if (v.includes('@') && kind === 'email') return `mailto:${v}`;
  if (kind === 'linkedin') return v.includes('linkedin.com') ? `https://${v}` : `https://linkedin.com/in/${v.replace(/^@/, '')}`;
  if (kind === 'github') return v.includes('github.com') ? `https://${v}` : `https://github.com/${v.replace(/^@/, '')}`;
  return `https://${v}`;
}

/** Shorter display text for a URL — the scheme and www. are noise on paper. */
function label(value) {
  return String(value || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
}

function dateRange(start, end, current) {
  const from = String(start || '').trim();
  const to = current ? 'Present' : String(end || '').trim();
  if (from && to) return `${from} – ${to}`;
  return from || to || '';
}

function joinParts(parts, sep) {
  return parts.filter((p) => p && String(p).trim()).join(sep);
}

function bulletList(highlights) {
  const items = (highlights || []).filter((h) => h && h.trim());
  if (!items.length) return '';
  return `<ul class="bullets">${items.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>`;
}

/* ---------------------------------------------------------------- *
 * Sections
 * ---------------------------------------------------------------- */

function sectionShell(title, inner) {
  if (!inner) return '';
  return `<section class="section"><h2>${esc(title)}</h2>${inner}</section>`;
}

function renderSummary(resume, titles) {
  const text = resume.basics.summary;
  if (!text.trim()) return '';
  return sectionShell(titles.summary, `<p class="summary">${esc(text)}</p>`);
}

function renderExperience(resume, titles) {
  const entries = resume.experience.filter((e) => e.role || e.company || e.highlights.length);
  if (!entries.length) return '';
  const inner = entries
    .map((e) => {
      const right = joinParts([dateRange(e.start, e.end, e.current)], '');
      const sub = joinParts([e.company, e.location], ' · ');
      return `<article class="entry">
        <div class="entry-head">
          <div class="entry-main">
            <h3>${esc(e.role)}</h3>
            ${sub ? `<div class="entry-sub">${esc(sub)}</div>` : ''}
          </div>
          ${right ? `<div class="entry-meta">${esc(right)}</div>` : ''}
        </div>
        ${bulletList(e.highlights)}
      </article>`;
    })
    .join('');
  return sectionShell(titles.experience, inner);
}

function renderEducation(resume, titles) {
  const entries = resume.education.filter((e) => e.school || e.degree || e.field);
  if (!entries.length) return '';
  const inner = entries
    .map((e) => {
      const degree = joinParts([e.degree, e.field], ', ');
      const right = dateRange(e.start, e.end, false);
      const sub = joinParts([degree, e.location], ' · ');
      return `<article class="entry">
        <div class="entry-head">
          <div class="entry-main">
            <h3>${esc(e.school)}</h3>
            ${sub ? `<div class="entry-sub">${esc(sub)}</div>` : ''}
          </div>
          ${right ? `<div class="entry-meta">${esc(right)}</div>` : ''}
        </div>
        ${e.details ? `<p class="entry-note">${esc(e.details)}</p>` : ''}
      </article>`;
    })
    .join('');
  return sectionShell(titles.education, inner);
}

function renderProjects(resume, titles) {
  const entries = resume.projects.filter((p) => p.name || p.highlights.length);
  if (!entries.length) return '';
  const inner = entries
    .map((p) => {
      const right = dateRange(p.start, p.end, false);
      const linkHtml = p.link ? ` <a class="entry-link" href="${esc(href(p.link))}">${esc(label(p.link))}</a>` : '';
      return `<article class="entry">
        <div class="entry-head">
          <div class="entry-main">
            <h3>${esc(p.name)}${linkHtml}</h3>
            ${p.role ? `<div class="entry-sub">${esc(p.role)}</div>` : ''}
          </div>
          ${right ? `<div class="entry-meta">${esc(right)}</div>` : ''}
        </div>
        ${bulletList(p.highlights)}
      </article>`;
    })
    .join('');
  return sectionShell(titles.projects, inner);
}

function renderSkills(resume, titles) {
  const groups = resume.skills.filter((g) => g.items.length || g.category);
  if (!groups.length) return '';
  const inner = `<div class="skills">${groups
    .map((g) => {
      const items = esc(g.items.join(', '));
      if (!items) return '';
      return g.category
        ? `<div class="skill-row"><span class="skill-label">${esc(g.category)}:</span><span class="skill-items">${items}</span></div>`
        : `<div class="skill-row"><span class="skill-items">${items}</span></div>`;
    })
    .join('')}</div>`;
  return sectionShell(titles.skills, inner);
}

function renderCertifications(resume, titles) {
  const entries = resume.certifications.filter((c) => c.name);
  if (!entries.length) return '';
  const inner = entries
    .map((c) => {
      const sub = joinParts([c.issuer], '');
      return `<div class="line-entry">
        <span class="line-main"><strong>${esc(c.name)}</strong>${sub ? ` — ${esc(sub)}` : ''}</span>
        ${c.date ? `<span class="entry-meta">${esc(c.date)}</span>` : ''}
      </div>`;
    })
    .join('');
  return sectionShell(titles.certifications, inner);
}

function renderAwards(resume, titles) {
  const entries = resume.awards.filter((a) => a.name);
  if (!entries.length) return '';
  const inner = entries
    .map((a) => {
      const sub = joinParts([a.issuer, a.description], ' — ');
      return `<div class="line-entry">
        <span class="line-main"><strong>${esc(a.name)}</strong>${sub ? ` — ${esc(sub)}` : ''}</span>
        ${a.date ? `<span class="entry-meta">${esc(a.date)}</span>` : ''}
      </div>`;
    })
    .join('');
  return sectionShell(titles.awards, inner);
}

const RENDERERS = {
  summary: renderSummary,
  experience: renderExperience,
  education: renderEducation,
  projects: renderProjects,
  skills: renderSkills,
  certifications: renderCertifications,
  awards: renderAwards,
};

function renderHeader(resume) {
  const b = resume.basics;
  const contacts = [];
  if (b.email) contacts.push(`<a href="${esc(href(b.email, 'email'))}">${esc(b.email)}</a>`);
  if (b.phone) contacts.push(esc(b.phone));
  if (b.location) contacts.push(esc(b.location));
  if (b.website) contacts.push(`<a href="${esc(href(b.website))}">${esc(label(b.website))}</a>`);
  if (b.linkedin) contacts.push(`<a href="${esc(href(b.linkedin, 'linkedin'))}">${esc(label(b.linkedin))}</a>`);
  if (b.github) contacts.push(`<a href="${esc(href(b.github, 'github'))}">${esc(label(b.github))}</a>`);

  return `<header class="header">
    <h1>${esc(b.name) || '<span class="placeholder">Your Name</span>'}</h1>
    ${b.headline ? `<div class="headline">${esc(b.headline)}</div>` : ''}
    ${contacts.length ? `<div class="contact">${contacts.join('<span class="sep">•</span>')}</div>` : ''}
  </header>`;
}

/* ---------------------------------------------------------------- *
 * Styles
 * ---------------------------------------------------------------- */

const THEME_CSS = {
  classic: `
    body { font-family: Georgia, 'Times New Roman', serif; }
    .header { text-align: center; }
    .header h1 { font-size: 2.05em; letter-spacing: 0.01em; }
    .headline { font-size: 1.02em; font-style: italic; color: var(--muted); }
    .contact { justify-content: center; }
    .section h2 {
      font-size: 0.98em; font-variant: small-caps; letter-spacing: 0.09em;
      text-align: center; border-bottom: 1px solid var(--rule); padding-bottom: 2px;
    }
    .entry h3 { font-size: 1.02em; }
  `,
  modern: `
    body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; }
    .header h1 { font-size: 2em; font-weight: 700; letter-spacing: -0.015em; color: var(--accent); }
    .headline { font-size: 1.02em; font-weight: 500; color: var(--muted); }
    .section h2 {
      font-size: 0.82em; font-weight: 700; text-transform: uppercase; letter-spacing: 0.13em;
      color: var(--accent); border-bottom: 2px solid var(--accent); padding-bottom: 3px;
    }
    .entry h3 { font-size: 1.02em; font-weight: 700; }
    .entry-meta { font-variant-numeric: tabular-nums; }
  `,
  compact: `
    body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; }
    .header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 0.6em; }
    .header h1 { font-size: 1.55em; font-weight: 700; }
    .headline { font-size: 0.98em; color: var(--muted); }
    .contact { width: 100%; }
    .section h2 {
      font-size: 0.78em; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em;
      color: var(--accent); border-bottom: 1px solid var(--rule); padding-bottom: 2px;
    }
    .entry { margin-top: 0.42em; }
    .entry h3 { font-size: 0.99em; font-weight: 700; }
    .bullets { margin-top: 0.12em; }
    .bullets li { margin-top: 0.08em; }
  `,
};

function baseCSS(settings) {
  const page = PAGE[settings.pageSize] || PAGE.Letter;
  return `
    :root {
      --accent: ${settings.accent};
      --ink: #14181f;
      --muted: #4a5260;
      --rule: #c8cdd6;
      --gap: ${settings.sectionGap}px;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
      background: #eef0f4;
      color: var(--ink);
      font-size: ${settings.fontSize}pt;
      line-height: ${settings.lineHeight};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      width: ${page.width}in;
      min-height: ${page.height}in;
      padding: ${settings.margin}in;
      margin: 18px auto;
      background: #fff;
      box-shadow: 0 2px 18px rgba(16, 22, 34, 0.16);
    }

    h1, h2, h3 { margin: 0; font-weight: 700; line-height: 1.2; }
    p { margin: 0; }
    a { color: inherit; text-decoration: none; }

    .header h1 .placeholder { color: #aab1bd; }
    .headline { margin-top: 2px; }
    .contact {
      display: flex; flex-wrap: wrap; align-items: center;
      gap: 0 0.45em; margin-top: 5px; font-size: 0.92em; color: var(--muted);
    }
    .contact .sep { color: var(--rule); }

    .section { margin-top: var(--gap); }
    .section h2 { margin-bottom: 0.4em; break-after: avoid; page-break-after: avoid; }

    .summary { text-align: left; }

    .entry { margin-top: 0.6em; }
    .entry:first-of-type { margin-top: 0; }
    .entry-head {
      display: flex; align-items: baseline; justify-content: space-between; gap: 1em;
      break-after: avoid; page-break-after: avoid; break-inside: avoid;
    }
    .entry-main { min-width: 0; }
    .entry-sub { color: var(--muted); font-size: 0.96em; }
    .entry-meta { color: var(--muted); font-size: 0.92em; white-space: nowrap; }
    .entry-link { font-weight: 400; font-size: 0.9em; color: var(--accent); }
    .entry-note { color: var(--muted); font-size: 0.96em; margin-top: 0.1em; }

    .bullets { margin: 0.2em 0 0; padding-left: 1.1em; }
    .bullets li { margin-top: 0.14em; }
    .bullets li::marker { color: var(--muted); }

    .skills { display: flex; flex-direction: column; gap: 0.2em; }
    .skill-row { display: flex; gap: 0.5em; align-items: baseline; }
    .skill-label { font-weight: 700; white-space: nowrap; }
    .skill-items { min-width: 0; }

    .line-entry { display: flex; justify-content: space-between; gap: 1em; align-items: baseline; margin-top: 0.22em; }
    .line-entry:first-child { margin-top: 0; }
    .line-main { min-width: 0; }

    @page { size: ${settings.pageSize}; margin: ${settings.margin}in; }
    @media print {
      body { background: #fff; }
      .sheet { width: auto; min-height: 0; padding: 0; margin: 0; box-shadow: none; }
    }
  `;
}

/**
 * @param {object} resumeInput   resume data (raw or normalized)
 * @param {object} settingsInput display settings (raw or normalized)
 * @returns {string} a complete HTML document
 */
export function renderResumeHTML(resumeInput, settingsInput) {
  const resume = normalizeResume(resumeInput);
  const settings = normalizeSettings(settingsInput);
  const titles = settings.sectionTitles;

  const body = settings.sectionOrder
    .map((key) => (RENDERERS[key] ? RENDERERS[key](resume, titles) : ''))
    .join('');

  const title = resume.basics.name ? `${resume.basics.name} — Resume` : 'Resume';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${baseCSS(settings)}${THEME_CSS[settings.theme] || THEME_CSS.classic}</style>
</head>
<body>
<div class="sheet">
${renderHeader(resume)}
${body}
</div>
</body>
</html>`;
}

/** Filename stem used for downloads, e.g. "Ada_Lovelace_Resume". */
export function resumeFilename(resume) {
  const name = String(resume?.basics?.name || '').trim();
  const stem = name ? name.replace(/[^\w\s-]/g, '').replace(/\s+/g, '_') : 'Resume';
  return name ? `${stem}_Resume` : 'Resume';
}
