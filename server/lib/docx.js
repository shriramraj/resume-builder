/**
 * Builds a Word document from the resume data.
 *
 * This is a native .docx — real paragraph styles, real bullet lists, editable
 * text — not a PDF wrapped in a Word container, so recruiters and applicant
 * tracking systems can read and edit it.
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
  convertInchesToTwip,
} from 'docx';

import { normalizeResume, normalizeSettings } from '../../shared/schema.js';

// Word measures pages and spacing in twips (1/1440 inch) and font sizes in half-points.
const PAGE_TWIPS = {
  Letter: { width: 12240, height: 15840 },
  A4: { width: 11906, height: 16838 },
};

const halfPoints = (pt) => Math.round(pt * 2);

function dateRange(start, end, current) {
  const from = String(start || '').trim();
  const to = current ? 'Present' : String(end || '').trim();
  if (from && to) return `${from} – ${to}`;
  return from || to || '';
}

function joinParts(parts, sep) {
  return parts.filter((p) => p && String(p).trim()).join(sep);
}

function fullUrl(value, kind) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (kind === 'email') return `mailto:${v}`;
  if (kind === 'linkedin' && !v.includes('linkedin.com')) return `https://linkedin.com/in/${v.replace(/^@/, '')}`;
  if (kind === 'github' && !v.includes('github.com')) return `https://github.com/${v.replace(/^@/, '')}`;
  return `https://${v}`;
}

function displayUrl(value) {
  return String(value || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}

export function buildDocx(resumeInput, settingsInput) {
  const resume = normalizeResume(resumeInput);
  const settings = normalizeSettings(settingsInput);
  const accent = settings.accent.replace('#', '').toUpperCase();
  const page = PAGE_TWIPS[settings.pageSize] || PAGE_TWIPS.Letter;
  const marginTwips = convertInchesToTwip(settings.margin);
  const contentWidth = page.width - marginTwips * 2;
  const base = settings.fontSize;
  const centered = settings.theme === 'classic';
  const titles = settings.sectionTitles;

  const MUTED = '4A5260';
  const children = [];

  /* -------- header -------- */

  children.push(
    new Paragraph({
      alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { after: 40 },
      children: [new TextRun({ text: resume.basics.name || 'Your Name', bold: true, size: halfPoints(base * 1.9), color: centered ? '14181F' : accent })],
    })
  );

  if (resume.basics.headline) {
    children.push(
      new Paragraph({
        alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT,
        spacing: { after: 40 },
        children: [new TextRun({ text: resume.basics.headline, italics: centered, size: halfPoints(base * 1.02), color: MUTED })],
      })
    );
  }

  const contactRuns = [];
  const pushContact = (text, url) => {
    if (!text) return;
    if (contactRuns.length) {
      contactRuns.push(new TextRun({ text: '  •  ', size: halfPoints(base * 0.92), color: 'C8CDD6' }));
    }
    const run = new TextRun({ text, size: halfPoints(base * 0.92), color: MUTED });
    contactRuns.push(url ? new ExternalHyperlink({ link: url, children: [run] }) : run);
  };

  pushContact(resume.basics.email, fullUrl(resume.basics.email, 'email'));
  pushContact(resume.basics.phone, '');
  pushContact(resume.basics.location, '');
  pushContact(displayUrl(resume.basics.website), fullUrl(resume.basics.website));
  pushContact(displayUrl(resume.basics.linkedin), fullUrl(resume.basics.linkedin, 'linkedin'));
  pushContact(displayUrl(resume.basics.github), fullUrl(resume.basics.github, 'github'));

  if (contactRuns.length) {
    children.push(
      new Paragraph({
        alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT,
        spacing: { after: 60 },
        children: contactRuns,
      })
    );
  }

  /* -------- section helpers -------- */

  const sectionHeading = (text) =>
    new Paragraph({
      spacing: { before: Math.round(settings.sectionGap * 14), after: 80 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 2, color: accent } },
      keepNext: true,
      alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT,
      children: [
        new TextRun({
          text: text.toUpperCase(),
          bold: true,
          size: halfPoints(base * 0.86),
          color: accent,
          characterSpacing: 24, // a touch of tracking, matching the HTML letter-spacing
        }),
      ],
    });

  /** Title on the left, date flush right via a tab stop at the text-column edge. */
  const entryHeading = (left, right) =>
    new Paragraph({
      tabStops: [{ type: TabStopType.RIGHT, position: contentWidth }],
      spacing: { before: 120, after: 0 },
      keepNext: true,
      children: [
        ...left,
        ...(right ? [new TextRun({ text: `\t${right}`, size: halfPoints(base * 0.92), color: MUTED })] : []),
      ],
    });

  const subLine = (text) =>
    new Paragraph({
      spacing: { after: 20 },
      keepNext: true,
      children: [new TextRun({ text, size: halfPoints(base * 0.96), color: MUTED })],
    });

  const bullet = (text) =>
    new Paragraph({
      bullet: { level: 0 },
      spacing: { before: 20, after: 20, line: Math.round(settings.lineHeight * 240) },
      children: [new TextRun({ text, size: halfPoints(base) })],
    });

  /* -------- sections -------- */

  const renderers = {
    summary: () => {
      if (!resume.basics.summary.trim()) return [];
      return [
        sectionHeading(titles.summary),
        new Paragraph({
          spacing: { line: Math.round(settings.lineHeight * 240) },
          children: [new TextRun({ text: resume.basics.summary, size: halfPoints(base) })],
        }),
      ];
    },

    experience: () => {
      const entries = resume.experience.filter((e) => e.role || e.company || e.highlights.length);
      if (!entries.length) return [];
      const out = [sectionHeading(titles.experience)];
      for (const e of entries) {
        out.push(entryHeading([new TextRun({ text: e.role, bold: true, size: halfPoints(base * 1.02) })], dateRange(e.start, e.end, e.current)));
        const sub = joinParts([e.company, e.location], ' · ');
        if (sub) out.push(subLine(sub));
        for (const h of e.highlights) out.push(bullet(h));
      }
      return out;
    },

    education: () => {
      const entries = resume.education.filter((e) => e.school || e.degree || e.field);
      if (!entries.length) return [];
      const out = [sectionHeading(titles.education)];
      for (const e of entries) {
        out.push(entryHeading([new TextRun({ text: e.school, bold: true, size: halfPoints(base * 1.02) })], dateRange(e.start, e.end, false)));
        const sub = joinParts([joinParts([e.degree, e.field], ', '), e.location], ' · ');
        if (sub) out.push(subLine(sub));
        if (e.details) out.push(subLine(e.details));
      }
      return out;
    },

    projects: () => {
      const entries = resume.projects.filter((p) => p.name || p.highlights.length);
      if (!entries.length) return [];
      const out = [sectionHeading(titles.projects)];
      for (const p of entries) {
        const left = [new TextRun({ text: p.name, bold: true, size: halfPoints(base * 1.02) })];
        if (p.link) {
          left.push(new TextRun({ text: '  ', size: halfPoints(base) }));
          left.push(
            new ExternalHyperlink({
              link: fullUrl(p.link),
              children: [new TextRun({ text: displayUrl(p.link), size: halfPoints(base * 0.9), color: accent })],
            })
          );
        }
        out.push(entryHeading(left, dateRange(p.start, p.end, false)));
        if (p.role) out.push(subLine(p.role));
        for (const h of p.highlights) out.push(bullet(h));
      }
      return out;
    },

    skills: () => {
      const groups = resume.skills.filter((g) => g.items.length);
      if (!groups.length) return [];
      const out = [sectionHeading(titles.skills)];
      for (const g of groups) {
        const runs = [];
        if (g.category) runs.push(new TextRun({ text: `${g.category}:  `, bold: true, size: halfPoints(base) }));
        runs.push(new TextRun({ text: g.items.join(', '), size: halfPoints(base) }));
        out.push(new Paragraph({ spacing: { before: 40, after: 40, line: Math.round(settings.lineHeight * 240) }, children: runs }));
      }
      return out;
    },

    certifications: () => {
      const entries = resume.certifications.filter((c) => c.name);
      if (!entries.length) return [];
      const out = [sectionHeading(titles.certifications)];
      for (const c of entries) {
        const left = [new TextRun({ text: c.name, bold: true, size: halfPoints(base) })];
        if (c.issuer) left.push(new TextRun({ text: ` — ${c.issuer}`, size: halfPoints(base) }));
        out.push(entryHeading(left, c.date));
      }
      return out;
    },

    awards: () => {
      const entries = resume.awards.filter((a) => a.name);
      if (!entries.length) return [];
      const out = [sectionHeading(titles.awards)];
      for (const a of entries) {
        const left = [new TextRun({ text: a.name, bold: true, size: halfPoints(base) })];
        const tail = joinParts([a.issuer, a.description], ' — ');
        if (tail) left.push(new TextRun({ text: ` — ${tail}`, size: halfPoints(base) }));
        out.push(entryHeading(left, a.date));
      }
      return out;
    },
  };

  for (const key of settings.sectionOrder) {
    if (renderers[key]) children.push(...renderers[key]());
  }

  const doc = new Document({
    creator: resume.basics.name || 'Resume Builder',
    title: resume.basics.name ? `${resume.basics.name} — Resume` : 'Resume',
    styles: {
      default: {
        document: {
          run: {
            font: settings.theme === 'classic' ? 'Georgia' : 'Calibri',
            size: halfPoints(base),
            color: '14181F',
          },
          paragraph: { spacing: { line: Math.round(settings.lineHeight * 240) } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: page.width, height: page.height },
            margin: { top: marginTwips, right: marginTwips, bottom: marginTwips, left: marginTwips },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
