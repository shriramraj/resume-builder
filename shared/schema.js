/**
 * The canonical resume shape.
 *
 * This module is imported unchanged by the Node server and by the browser, so it
 * must stay dependency-free and use only syntax both understand.
 */

export const SECTIONS = [
  { key: 'summary', title: 'Summary' },
  { key: 'experience', title: 'Experience' },
  { key: 'education', title: 'Education' },
  { key: 'projects', title: 'Projects' },
  { key: 'skills', title: 'Skills' },
  { key: 'certifications', title: 'Certifications' },
  { key: 'awards', title: 'Awards' },
];

export const SECTION_KEYS = SECTIONS.map((s) => s.key);

export const THEMES = [
  { key: 'classic', label: 'Classic', note: 'Serif, centered header' },
  { key: 'modern', label: 'Modern', note: 'Sans-serif, accent rules' },
  { key: 'compact', label: 'Compact', note: 'Dense, fits more on a page' },
];

export function emptyResume() {
  return {
    basics: {
      name: '',
      headline: '',
      email: '',
      phone: '',
      location: '',
      website: '',
      linkedin: '',
      github: '',
      summary: '',
    },
    experience: [],
    education: [],
    projects: [],
    skills: [],
    certifications: [],
    awards: [],
  };
}

export function emptyExperience() {
  return { role: '', company: '', location: '', start: '', end: '', current: false, highlights: [''] };
}

export function emptyEducation() {
  return { school: '', degree: '', field: '', location: '', start: '', end: '', details: '' };
}

export function emptyProject() {
  return { name: '', role: '', link: '', start: '', end: '', highlights: [''] };
}

export function emptySkillGroup() {
  return { category: '', items: [] };
}

export function emptyCertification() {
  return { name: '', issuer: '', date: '' };
}

export function emptyAward() {
  return { name: '', issuer: '', date: '', description: '' };
}

export function defaultSettings() {
  return {
    theme: 'classic',
    accent: '#1f3a5f',
    fontSize: 10.5,
    lineHeight: 1.35,
    sectionGap: 14,
    pageSize: 'Letter',
    margin: 0.6,
    sectionOrder: [...SECTION_KEYS],
    sectionTitles: Object.fromEntries(SECTIONS.map((s) => [s.key, s.title])),
    showIcons: true,
  };
}

/* ------------------------------------------------------------------ *
 * Coercion
 *
 * Input can come from a model response, an uploaded .json file, or an
 * older saved document, so every field is forced into the expected type
 * rather than trusted.
 * ------------------------------------------------------------------ */

const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const bool = (v) => v === true || v === 'true';
const arr = (v) => (Array.isArray(v) ? v : []);
const strList = (v) => arr(v).map(str).filter(Boolean);

export function normalizeResume(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const b = raw.basics && typeof raw.basics === 'object' ? raw.basics : {};

  return {
    basics: {
      name: str(b.name),
      headline: str(b.headline),
      email: str(b.email),
      phone: str(b.phone),
      location: str(b.location),
      website: str(b.website),
      linkedin: str(b.linkedin),
      github: str(b.github),
      summary: str(b.summary),
    },
    experience: arr(raw.experience).map((e) => ({
      role: str(e?.role),
      company: str(e?.company),
      location: str(e?.location),
      start: str(e?.start),
      end: str(e?.end),
      current: bool(e?.current),
      highlights: strList(e?.highlights),
    })),
    education: arr(raw.education).map((e) => ({
      school: str(e?.school),
      degree: str(e?.degree),
      field: str(e?.field),
      location: str(e?.location),
      start: str(e?.start),
      end: str(e?.end),
      details: str(e?.details),
    })),
    projects: arr(raw.projects).map((p) => ({
      name: str(p?.name),
      role: str(p?.role),
      link: str(p?.link),
      start: str(p?.start),
      end: str(p?.end),
      highlights: strList(p?.highlights),
    })),
    skills: arr(raw.skills).map((s) => ({
      category: str(s?.category),
      items: strList(s?.items),
    })),
    certifications: arr(raw.certifications).map((c) => ({
      name: str(c?.name),
      issuer: str(c?.issuer),
      date: str(c?.date),
    })),
    awards: arr(raw.awards).map((a) => ({
      name: str(a?.name),
      issuer: str(a?.issuer),
      date: str(a?.date),
      description: str(a?.description),
    })),
  };
}

export function normalizeSettings(input) {
  const d = defaultSettings();
  const s = input && typeof input === 'object' ? input : {};
  const num = (v, fallback, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  // Any section the caller omitted is appended so a stale saved file can't
  // silently hide a section that exists in the data.
  const order = arr(s.sectionOrder).filter((k) => SECTION_KEYS.includes(k));
  for (const key of SECTION_KEYS) if (!order.includes(key)) order.push(key);

  return {
    theme: THEMES.some((t) => t.key === s.theme) ? s.theme : d.theme,
    accent: /^#[0-9a-f]{6}$/i.test(String(s.accent)) ? s.accent : d.accent,
    fontSize: num(s.fontSize, d.fontSize, 8, 14),
    lineHeight: num(s.lineHeight, d.lineHeight, 1, 2),
    sectionGap: num(s.sectionGap, d.sectionGap, 4, 40),
    pageSize: s.pageSize === 'A4' ? 'A4' : 'Letter',
    margin: num(s.margin, d.margin, 0.25, 1.5),
    sectionOrder: order,
    sectionTitles: { ...d.sectionTitles, ...(s.sectionTitles && typeof s.sectionTitles === 'object' ? s.sectionTitles : {}) },
    showIcons: s.showIcons === undefined ? d.showIcons : bool(s.showIcons),
  };
}

export function normalizeDocument(input) {
  const doc = input && typeof input === 'object' ? input : {};
  // Accept a bare resume object as well as a full { resume, settings } document.
  const resume = doc.resume ?? (doc.basics || doc.experience ? doc : {});
  return {
    version: 1,
    resume: normalizeResume(resume),
    settings: normalizeSettings(doc.settings),
  };
}

export function isResumeEmpty(resume) {
  const r = normalizeResume(resume);
  return (
    !r.basics.name &&
    !r.basics.summary &&
    r.experience.length === 0 &&
    r.education.length === 0 &&
    r.projects.length === 0 &&
    r.skills.length === 0
  );
}

/* ------------------------------------------------------------------ *
 * JSON Schema for Claude's structured outputs.
 *
 * Structured outputs require `additionalProperties: false` and an explicit
 * `required` list on every object, and do not support length/pattern
 * constraints — hence every field is listed and may be an empty string.
 * ------------------------------------------------------------------ */

const objectOf = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const text = (description) => ({ type: 'string', description });
const textList = (description) => ({ type: 'array', items: { type: 'string' }, description });

export const RESUME_JSON_SCHEMA = objectOf({
  basics: objectOf({
    name: text('Full name.'),
    headline: text('Professional title, e.g. "Senior Backend Engineer". Empty string if absent.'),
    email: text('Email address, or empty string.'),
    phone: text('Phone number, or empty string.'),
    location: text('City and region, e.g. "Austin, TX". Empty string if absent.'),
    website: text('Personal site URL, or empty string.'),
    linkedin: text('LinkedIn URL or handle, or empty string.'),
    github: text('GitHub URL or handle, or empty string.'),
    summary: text('Professional summary paragraph, or empty string if the resume has none.'),
  }),
  experience: {
    type: 'array',
    description: 'Work history, most recent first.',
    items: objectOf({
      role: text('Job title.'),
      company: text('Employer name.'),
      location: text('Job location, or empty string.'),
      start: text('Start date as written, e.g. "Mar 2021".'),
      end: text('End date, or empty string when this is the current role.'),
      current: { type: 'boolean', description: 'True when this is the person\'s current role.' },
      highlights: textList('Bullet points for this role, one accomplishment per string, without a leading bullet character.'),
    }),
  },
  education: {
    type: 'array',
    description: 'Degrees and schooling, most recent first.',
    items: objectOf({
      school: text('Institution name.'),
      degree: text('Degree earned, e.g. "B.S.". Empty string if absent.'),
      field: text('Field of study, e.g. "Computer Science". Empty string if absent.'),
      location: text('School location, or empty string.'),
      start: text('Start year, or empty string.'),
      end: text('Graduation year, or empty string.'),
      details: text('GPA, honors, or coursework on one line. Empty string if absent.'),
    }),
  },
  projects: {
    type: 'array',
    description: 'Notable personal or professional projects. Empty array if the resume has none.',
    items: objectOf({
      name: text('Project name.'),
      role: text('The person\'s role on the project, or empty string.'),
      link: text('Project URL, or empty string.'),
      start: text('Start date, or empty string.'),
      end: text('End date, or empty string.'),
      highlights: textList('Bullet points describing the project.'),
    }),
  },
  skills: {
    type: 'array',
    description: 'Skills grouped by category. Use a single group with an empty category when the resume lists skills ungrouped.',
    items: objectOf({
      category: text('Group label, e.g. "Languages". Empty string when ungrouped.'),
      items: textList('Individual skills in this group.'),
    }),
  },
  certifications: {
    type: 'array',
    description: 'Professional certifications. Empty array if none.',
    items: objectOf({
      name: text('Certification name.'),
      issuer: text('Issuing body, or empty string.'),
      date: text('Date earned, or empty string.'),
    }),
  },
  awards: {
    type: 'array',
    description: 'Awards and honors. Empty array if none.',
    items: objectOf({
      name: text('Award name.'),
      issuer: text('Awarding body, or empty string.'),
      date: text('Date received, or empty string.'),
      description: text('One-line description, or empty string.'),
    }),
  },
});

export const REVISION_JSON_SCHEMA = objectOf({
  resume: RESUME_JSON_SCHEMA,
  changes: {
    type: 'array',
    description: 'One entry per edit made, in the order applied. Empty array only if the instruction required no change.',
    items: objectOf({
      where: text('Where the edit landed, e.g. "Experience — Acme Corp" or "Summary".'),
      what: text('One sentence, past tense, describing what changed and why.'),
    }),
  },
  note: text('A short message to the user: what you could not do, what you assumed, or anything they should check. Empty string when there is nothing worth flagging.'),
});
