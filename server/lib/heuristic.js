/**
 * A rules-based resume parser used when no Anthropic API key is configured.
 *
 * It reads section headings, dates, and bullet markers to get the text into the
 * right fields. It is approximate by nature — unusual layouts will need manual
 * cleanup in the editor — but it means the app is useful without a key.
 */

import { emptyResume } from '../../shared/schema.js';

const SECTION_ALIASES = {
  summary: ['SUMMARY', 'PROFESSIONALSUMMARY', 'PROFILE', 'ABOUT', 'ABOUTME', 'OBJECTIVE', 'CAREEROBJECTIVE', 'OVERVIEW'],
  experience: [
    'EXPERIENCE', 'WORKEXPERIENCE', 'PROFESSIONALEXPERIENCE', 'EMPLOYMENT', 'EMPLOYMENTHISTORY',
    'WORKHISTORY', 'RELEVANTEXPERIENCE', 'CAREERHISTORY', 'WORK',
  ],
  education: ['EDUCATION', 'ACADEMICBACKGROUND', 'ACADEMICS', 'EDUCATIONANDTRAINING'],
  projects: ['PROJECTS', 'PERSONALPROJECTS', 'SELECTEDPROJECTS', 'PROJECTEXPERIENCE', 'OPENSOURCE', 'SIDEPROJECTS'],
  skills: ['SKILLS', 'TECHNICALSKILLS', 'CORECOMPETENCIES', 'COMPETENCIES', 'TECHNOLOGIES', 'TECHSTACK', 'EXPERTISE', 'SKILLSANDTOOLS'],
  certifications: ['CERTIFICATIONS', 'CERTIFICATES', 'LICENSES', 'CERTIFICATIONSANDLICENSES', 'LICENSESANDCERTIFICATIONS'],
  awards: ['AWARDS', 'HONORS', 'AWARDSANDHONORS', 'HONORSANDAWARDS', 'ACHIEVEMENTS', 'RECOGNITION'],
};

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?';
const POINT = `(?:${MONTH}\\s*'?\\d{2,4}|\\d{1,2}\\/\\d{4}|\\d{4})`;
const NOW = '(?:Present|Current|Now|Today|Ongoing)';
const RANGE_RE = new RegExp(`(${POINT})\\s*(?:–|—|-|to|until)\\s*(${POINT}|${NOW})`, 'i');
const SINGLE_DATE_RE = new RegExp(`^\\s*(${POINT})\\s*$`, 'i');
// A year parked at the end of a line, as certifications and awards usually write it.
const TRAILING_DATE_RE = /[\s|—–·,]\s*((?:19|20)\d{2})\s*$/;

const BULLET_RE = /^\s*[•·▪◦‣∙*+•▪●]\s+|^\s*[-–—]\s+/;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
const URL_RE = /(?:https?:\/\/)?(?:www\.)?[\w-]+\.[a-z]{2,}(?:\/[\w#!:.?+=&%@\-/]*)?/gi;

/** PDF extraction often letter-spaces small-caps headings ("S U M M A RY"). */
const squash = (line) => line.replace(/[\s.:•|]/g, '').toUpperCase();

function sectionFor(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 45) return null;
  if (BULLET_RE.test(trimmed)) return null;
  const key = squash(trimmed);
  if (!key) return null;
  for (const [section, aliases] of Object.entries(SECTION_ALIASES)) {
    if (aliases.includes(key)) return section;
  }
  return null;
}

function stripBullet(line) {
  return line.replace(BULLET_RE, '').trim();
}

function takeDates(text) {
  const match = RANGE_RE.exec(text);
  if (match) {
    const end = /present|current|now|today|ongoing/i.test(match[2]) ? '' : match[2].trim();
    return {
      rest: text.replace(match[0], '').replace(/[\s|,·–—-]+$/, '').trim(),
      start: match[1].trim(),
      end,
      current: end === '',
    };
  }
  const single = SINGLE_DATE_RE.exec(text);
  if (single) return { rest: '', start: '', end: single[1].trim(), current: false };
  const trailing = TRAILING_DATE_RE.exec(text);
  if (trailing) {
    return {
      rest: text.slice(0, trailing.index).replace(/[\s|,·–—-]+$/, '').trim(),
      start: '',
      end: trailing[1],
      current: false,
    };
  }
  return { rest: text, start: '', end: '', current: false };
}

const hasAnyDate = (line) => RANGE_RE.test(line) || SINGLE_DATE_RE.test(line) || TRAILING_DATE_RE.test(line);

/** Splits "Company · Austin, TX" or "Company — Austin, TX" into its two parts. */
function splitLocation(text) {
  const parts = text.split(/\s+[·|]\s+|\s+[–—]\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { head: parts.slice(0, -1).join(' — '), location: parts[parts.length - 1] };
  }
  // Case-sensitive on purpose: the trailing part has to look like a real state
  // code, or "Engineer, Acme" reads as a location.
  const cityState = /^(.*?),\s*([A-Za-z .'-]+,\s*[A-Z]{2}|[A-Z]{2})$/.exec(text);
  if (cityState) return { head: cityState[1].trim(), location: cityState[2].trim() };

  const workplace = /^(.*),\s*(remote|hybrid|on-?site)$/i.exec(text);
  if (workplace) return { head: workplace[1].trim(), location: workplace[2].trim() };

  return { head: text.trim(), location: '' };
}

/** A line that reads as a sentence rather than a heading — i.e. an achievement. */
function looksLikeProse(line) {
  return line.length > 85 || (/[.!?]$/.test(line) && line.split(/\s+/).length > 8);
}

/**
 * Groups a section's lines into entries.
 *
 * A new entry starts on a non-bullet line that follows a bullet, or on a second
 * dated line within the same entry. The bullet test alone isn't enough: text
 * extracted from a PDF frequently drops the bullet glyphs, leaving every line
 * looking like a heading, so prose lines are recovered as bullets too.
 */
function chunkEntries(lines) {
  const chunks = [];
  let current = null;
  let previousWasBullet = false;

  const startChunk = () => {
    current = { head: [], bullets: [], hasDate: false };
    chunks.push(current);
  };

  /** True when this line is the tail of a sentence wrapped from the line above. */
  const isContinuation = (line) => {
    if (!current?.bullets.length) return false;
    const previous = current.bullets[current.bullets.length - 1];
    return !/[.!?:;]$/.test(previous) && /^[a-z0-9(]/.test(line);
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      previousWasBullet = false;
      continue;
    }
    const isBullet = BULLET_RE.test(raw);

    if (!current) startChunk();

    if (isBullet) {
      current.bullets.push(stripBullet(raw));
      previousWasBullet = true;
      continue;
    }

    if (isContinuation(line)) {
      current.bullets[current.bullets.length - 1] += ` ${line}`;
      previousWasBullet = false;
      continue;
    }

    // Prose belongs to the entry already in progress — it never starts a new one.
    if (current.head.length >= 1 && looksLikeProse(line)) {
      current.bullets.push(line);
      previousWasBullet = false;
      continue;
    }

    // A heading-shaped line after any body text, or a second date within one
    // entry, means the next job/degree has begun.
    const dated = hasAnyDate(line);
    if (previousWasBullet || current.bullets.length > 0 || (dated && current.hasDate)) startChunk();

    current.head.push(line);
    if (dated) current.hasDate = true;
    previousWasBullet = false;
  }
  return chunks.filter((c) => c.head.length || c.bullets.length);
}

function parseExperience(lines) {
  return chunkEntries(lines).map((chunk) => {
    let start = '';
    let end = '';
    let current = false;
    const head = chunk.head.map((line) => {
      const dates = takeDates(line);
      if (dates.start || dates.end) {
        if (!start && !end) {
          start = dates.start;
          end = dates.end;
          current = dates.current;
        }
        return dates.rest;
      }
      return line;
    }).filter(Boolean);

    // "Senior Engineer at Acme" and "Senior Engineer, Acme" are both common.
    let role = head[0] || '';
    let company = head[1] || '';
    let location = '';
    const atSplit = /^(.*?)\s+(?:at|@|\||·|–|—)\s+(.*)$/.exec(role);
    if (!company && atSplit) {
      role = atSplit[1].trim();
      company = atSplit[2].trim();
    }
    if (company) {
      const split = splitLocation(company);
      company = split.head;
      location = split.location;
    } else {
      const split = splitLocation(role);
      if (split.location) {
        role = split.head;
        location = split.location;
      }
      // "Engineer, Acme" — the widespread "Title, Company" shorthand.
      if (!company && (role.match(/,/g) || []).length === 1) {
        const [title, employer] = role.split(',');
        role = title.trim();
        company = employer.trim();
      }
    }

    return {
      role,
      company,
      location,
      start,
      end,
      current,
      highlights: chunk.bullets.length ? chunk.bullets : head.slice(2),
    };
  }).filter((e) => e.role || e.company || e.highlights.length);
}

function parseEducation(lines) {
  const DEGREE_RE = /\b(B\.?S\.?|B\.?A\.?|M\.?S\.?|M\.?A\.?|MBA|Ph\.?D\.?|Bachelor|Master|Associate|Doctor)\b[\w.\s]*/i;
  return chunkEntries(lines).map((chunk) => {
    let start = '';
    let end = '';
    const head = chunk.head.map((line) => {
      const dates = takeDates(line);
      if (dates.start || dates.end) {
        if (!start && !end) {
          start = dates.start;
          end = dates.end;
        }
        return dates.rest;
      }
      return line;
    }).filter(Boolean);

    const schoolLine = head.find((l) => /university|college|institute|school|academy/i.test(l)) || head[0] || '';
    const rest = head.filter((l) => l !== schoolLine);
    const degreeLine = rest.find((l) => DEGREE_RE.test(l)) || (DEGREE_RE.test(schoolLine) ? schoolLine : '');

    let degree = '';
    let field = '';
    if (degreeLine) {
      const match = DEGREE_RE.exec(degreeLine);
      degree = match ? match[0].trim().replace(/[,\s]+$/, '') : '';
      field = degreeLine.replace(match ? match[0] : '', '').replace(/^[\s,in]+/i, '').trim();
      const split = splitLocation(field);
      field = split.head;
    }

    const school = splitLocation(schoolLine);
    const details = rest.filter((l) => l !== degreeLine).concat(chunk.bullets).join(' ').trim();

    return { school: school.head, degree, field, location: school.location, start, end, details };
  }).filter((e) => e.school || e.degree);
}

function parseProjects(lines) {
  return chunkEntries(lines).map((chunk) => {
    let start = '';
    let end = '';
    let link = '';
    const head = chunk.head.map((line) => {
      const dates = takeDates(line);
      let text = line;
      if (dates.start || dates.end) {
        if (!start && !end) {
          start = dates.start;
          end = dates.end;
        }
        text = dates.rest;
      }
      const urls = text.match(URL_RE);
      if (urls && !link) {
        link = urls[0];
        text = text.replace(urls[0], '').replace(/[\s|,·–—()-]+$/, '').trim();
      }
      return text;
    }).filter(Boolean);

    return {
      name: head[0] || '',
      role: head[1] || '',
      link,
      start,
      end,
      highlights: chunk.bullets.length ? chunk.bullets : head.slice(2),
    };
  }).filter((p) => p.name || p.highlights.length);
}

function parseSkills(lines) {
  const groups = [];
  const loose = [];
  for (const raw of lines) {
    const line = stripBullet(raw).trim();
    if (!line) continue;
    const labelled = /^([A-Za-z][\w &/+.-]{0,38}?)\s*[:—–]\s*(.+)$/.exec(line);
    if (labelled) {
      groups.push({
        category: labelled[1].trim(),
        items: labelled[2].split(/[,;|·•]/).map((s) => s.trim()).filter(Boolean),
      });
    } else {
      loose.push(...line.split(/[,;|·•]/).map((s) => s.trim()).filter(Boolean));
    }
  }
  if (loose.length) groups.push({ category: '', items: loose });
  return groups.filter((g) => g.items.length);
}

/**
 * Splits one-per-line entries into name / trailing parts / date.
 * Only em dash, pipe and middot separate fields — an en dash is left alone
 * because certification names use it ("Solutions Architect – Professional").
 */
function parseLineEntries(lines) {
  return lines
    .map((raw) => stripBullet(raw).trim())
    .filter(Boolean)
    .map((line) => {
      const dates = takeDates(line);
      const text = (dates.rest || line).trim();
      const parts = text.split(/\s+[—|·]\s+/).map((p) => p.trim()).filter(Boolean);
      return { parts, date: dates.end || dates.start || '' };
    })
    .filter((e) => e.parts.length);
}

function parseCertifications(lines) {
  return parseLineEntries(lines).map(({ parts, date }) => ({
    name: parts[0],
    issuer: parts.slice(1).join(' — '),
    date,
  }));
}

function parseAwards(lines) {
  return parseLineEntries(lines).map(({ parts, date }) => ({
    name: parts[0],
    issuer: parts[1] || '',
    date,
    description: parts.slice(2).join(' — '),
  }));
}

function parseBasics(lines, resume) {
  const joined = lines.join('\n');

  const email = EMAIL_RE.exec(joined)?.[0] || '';
  const phone = PHONE_RE.exec(joined.replace(EMAIL_RE, ''))?.[0] || '';

  // Strip emails first: the local part of "priya.raman@example.com" otherwise
  // matches the URL pattern and gets mistaken for a personal website.
  const withoutEmails = joined.replace(new RegExp(EMAIL_RE.source, 'g'), ' ');
  const urls = (withoutEmails.match(URL_RE) || []).filter((u) => !u.includes('@'));
  const pick = (host) => urls.find((u) => u.toLowerCase().includes(host)) || '';
  const linkedin = pick('linkedin.com');
  const github = pick('github.com');
  const website =
    urls.find((u) => !/linkedin\.com|github\.com/i.test(u) && !/\.(png|jpg|pdf)$/i.test(u)) || '';

  // The name is normally the first line that isn't contact details.
  let name = '';
  let headline = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (EMAIL_RE.test(line) || PHONE_RE.test(line) || /linkedin\.com|github\.com/i.test(line)) continue;
    if (!name) {
      name = line.replace(/\s{2,}/g, ' ');
      continue;
    }
    if (!headline && line.length < 70 && !/\d{4}/.test(line)) headline = line;
    break;
  }

  // A location can sit on the contact line among other fields.
  let location = '';
  for (const raw of lines) {
    const candidates = raw.split(/\s*[|•·]\s*|\s{2,}/);
    const hit = candidates.find((c) => /^[A-Za-z .'-]+,\s*(?:[A-Z]{2}|[A-Za-z ]{3,})$/.test(c.trim()) && c.trim().length < 40);
    if (hit) {
      location = hit.trim();
      break;
    }
  }

  resume.basics = { name, headline, email, phone, location, website, linkedin, github, summary: '' };
}

/**
 * @param {string} text plain text of a resume
 * @returns {object} a resume object in the canonical shape
 */
export function parseResumeText(text) {
  const resume = emptyResume();
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');

  // Split into a preamble (contact block) plus one bucket per recognised heading.
  const preamble = [];
  const buckets = {};
  let currentSection = null;

  for (const line of lines) {
    const section = sectionFor(line);
    if (section) {
      currentSection = section;
      buckets[section] = buckets[section] || [];
      continue;
    }
    if (currentSection) buckets[currentSection].push(line);
    else preamble.push(line);
  }

  parseBasics(preamble, resume);

  if (buckets.summary) {
    resume.basics.summary = buckets.summary.map((l) => stripBullet(l).trim()).filter(Boolean).join(' ');
  } else {
    // No SUMMARY heading: a long prose paragraph in the preamble is usually one.
    const prose = preamble.map((l) => l.trim()).filter((l) => l.length > 120);
    if (prose.length) resume.basics.summary = prose.join(' ');
  }

  if (buckets.experience) resume.experience = parseExperience(buckets.experience);
  if (buckets.education) resume.education = parseEducation(buckets.education);
  if (buckets.projects) resume.projects = parseProjects(buckets.projects);
  if (buckets.skills) resume.skills = parseSkills(buckets.skills);
  if (buckets.certifications) resume.certifications = parseCertifications(buckets.certifications);
  if (buckets.awards) resume.awards = parseAwards(buckets.awards);

  return resume;
}
