import {
  SECTIONS,
  THEMES,
  defaultSettings,
  emptyAward,
  emptyCertification,
  emptyEducation,
  emptyExperience,
  emptyProject,
  emptyResume,
  emptySkillGroup,
  isResumeEmpty,
  normalizeDocument,
} from '/shared/schema.js';
import { renderResumeHTML } from '/shared/template.js';
import { SAMPLE_RESUME } from '/shared/sample.js';

const STORAGE_KEY = 'resume-builder:doc';
const $ = (id) => document.getElementById(id);

/* ================================================================== *
 * State
 * ================================================================== */

const state = {
  doc: { version: 1, resume: emptyResume(), settings: defaultSettings() },
  history: [],
  future: [],
  config: { aiEnabled: false, pdfAvailable: true },
  zoom: 1,
  autoZoom: true,
  pendingFile: null,
};

const resume = () => state.doc.resume;
const settings = () => state.doc.settings;
const clone = (value) => structuredClone(value);

/* ================================================================== *
 * Small helpers
 * ================================================================== */

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'value') node.value = value;
    else if (key === 'checked') node.checked = Boolean(value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) if (child != null) node.append(child);
  return node;
}

function toast(message, kind = '') {
  const node = h('div', { class: `toast ${kind ? `is-${kind}` : ''}`, text: message });
  $('toasts').append(node);
  setTimeout(() => {
    node.style.transition = 'opacity .3s';
    node.style.opacity = '0';
    setTimeout(() => node.remove(), 300);
  }, kind === 'error' ? 8000 : 4200);
}

function setBusy(text) {
  if (!text) {
    $('busy').hidden = true;
    return;
  }
  $('busy-text').textContent = text;
  $('busy').hidden = false;
}

async function api(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body?.error) message = body.error;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }
  return response;
}

/* ================================================================== *
 * Undo / redo
 *
 * Typing shouldn't create one history entry per keystroke, so edits to a
 * single field are coalesced: the first keypress in a field snapshots, and
 * moving to another field (or a structural change) starts a new entry.
 * ================================================================== */

let editSession = null;

function pushHistory() {
  state.history.push(clone(state.doc));
  if (state.history.length > 60) state.history.shift();
  state.future.length = 0;
  updateHistoryButtons();
}

function beginFieldEdit(key) {
  if (editSession === key) return;
  editSession = key;
  pushHistory();
}

const endFieldEdit = () => {
  editSession = null;
};

function updateHistoryButtons() {
  $('btn-undo').disabled = state.history.length === 0;
  $('btn-redo').disabled = state.future.length === 0;
}

function undo() {
  if (!state.history.length) return;
  state.future.push(clone(state.doc));
  state.doc = state.history.pop();
  editSession = null;
  renderAll();
  updateHistoryButtons();
}

function redo() {
  if (!state.future.length) return;
  state.history.push(clone(state.doc));
  state.doc = state.future.pop();
  editSession = null;
  renderAll();
  updateHistoryButtons();
}

/* ================================================================== *
 * Persistence
 * ================================================================== */

let saveTimer = null;
function saveLocal() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.doc));
    } catch {
      /* private mode or quota — the app still works, it just won't restore */
    }
  }, 400);
}

function loadLocal() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return false;
    state.doc = normalizeDocument(JSON.parse(saved));
    return !isResumeEmpty(state.doc.resume);
  } catch {
    return false;
  }
}

/* ================================================================== *
 * Preview
 *
 * The iframe is written once and then patched in place. Replacing srcdoc on
 * every keystroke would reset the scroll position and flash white.
 * ================================================================== */

const frame = $('preview-frame');
let previewQueued = false;

function bootstrapFrame() {
  const doc = frame.contentDocument;
  doc.open();
  doc.write('<!doctype html><html><head><meta charset="utf-8"><style id="resume-style"></style><style id="zoom-style"></style></head><body></body></html>');
  doc.close();
}

function updatePreview() {
  if (previewQueued) return;
  previewQueued = true;
  requestAnimationFrame(() => {
    previewQueued = false;
    const doc = frame.contentDocument;
    if (!doc || !doc.getElementById('resume-style')) bootstrapFrame();

    const html = renderResumeHTML(resume(), settings());
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const target = frame.contentDocument;
    target.getElementById('resume-style').textContent = parsed.querySelector('style').textContent;
    target.body.innerHTML = parsed.body.innerHTML;
    applyZoom();
  });
}

function applyZoom() {
  const style = frame.contentDocument?.getElementById('zoom-style');
  if (style) style.textContent = `.sheet { zoom: ${state.zoom}; }`;
  $('zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
}

function fitZoom() {
  const pageInches = settings().pageSize === 'A4' ? 8.27 : 8.5;
  const available = frame.clientWidth - 48;
  if (available <= 0) return;
  state.zoom = Math.max(0.35, Math.min(1, available / (pageInches * 96)));
  state.autoZoom = true;
  applyZoom();
}

function setZoom(value) {
  state.zoom = Math.max(0.35, Math.min(2, value));
  state.autoZoom = false;
  applyZoom();
}

/* ================================================================== *
 * Shared form controls
 * ================================================================== */

function labelled(labelText, control, hint) {
  return h('label', { class: 'field' },
    labelText ? h('span', { class: 'field-label', text: labelText }) : null,
    hint ? h('span', { class: 'field-hint', text: hint }) : null,
    control);
}

/**
 * A text input or textarea bound to the document.
 * @param {string} key   identity for undo coalescing
 * @param {Function} get current value
 * @param {Function} set writes the new value into the document
 */
function textControl(key, get, set, { rows = 0, placeholder = '', type = 'text' } = {}) {
  const control = h(rows ? 'textarea' : 'input', {
    placeholder,
    ...(rows ? { rows } : { type }),
    onInput: (event) => {
      beginFieldEdit(key);
      set(event.target.value);
      afterEdit();
    },
    onChange: endFieldEdit,
    onBlur: endFieldEdit,
  });
  control.value = get() ?? '';
  return control;
}

function textField(labelText, key, get, set, options = {}) {
  return labelled(labelText, textControl(key, get, set, options), options.hint);
}

/** Called after a value changes without altering the form's structure. */
function afterEdit() {
  updatePreview();
  saveLocal();
}

/** Called after add/remove/reorder, which needs the form rebuilt too. */
function afterStructuralEdit() {
  renderEditPanel();
  renderDesignPanel();
  updatePreview();
  saveLocal();
}

function cardTools(list, index, onChanged) {
  const move = (delta) => {
    pushHistory();
    const [item] = list.splice(index, 1);
    list.splice(index + delta, 0, item);
    onChanged();
  };
  return h('div', { class: 'card-tools' },
    h('button', { type: 'button', title: 'Move up', 'aria-label': 'Move up', disabled: index === 0, onClick: () => move(-1) }, '↑'),
    h('button', { type: 'button', title: 'Move down', 'aria-label': 'Move down', disabled: index === list.length - 1, onClick: () => move(1) }, '↓'),
    h('button', {
      type: 'button', class: 'remove', title: 'Delete', 'aria-label': 'Delete',
      onClick: () => {
        pushHistory();
        list.splice(index, 1);
        onChanged();
      },
    }, '✕'));
}

/**
 * A collapsible editor section backed by an array of entries.
 * @param {object} spec
 * @param {string} spec.title      heading text
 * @param {Array}  spec.list       the array being edited
 * @param {Function} spec.itemLabel  card heading for one entry
 * @param {Function} spec.fields   builds the inputs for one entry
 * @param {Function} spec.create   makes a blank entry
 * @param {string} spec.addLabel   text for the add button
 */
function listSection({ title, list, itemLabel, fields, create, addLabel, empty }) {
  const body = h('div', { class: 'section-body' });

  if (!list.length && empty) body.append(h('p', { class: 'empty-note', text: empty }));

  list.forEach((item, index) => {
    body.append(h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('span', { class: 'card-title', text: itemLabel(item, index) }),
        cardTools(list, index, afterStructuralEdit)),
      ...fields(item, index)));
  });

  body.append(h('button', {
    type: 'button', class: 'add-btn',
    onClick: () => {
      pushHistory();
      list.push(create());
      afterStructuralEdit();
    },
  }, addLabel));

  return h('details', { class: 'section-block', open: list.length > 0 },
    h('summary', {},
      h('span', { text: title }),
      h('span', { class: 'section-count', text: String(list.length) })),
    body);
}

/* ================================================================== *
 * Edit panel
 * ================================================================== */

function basicsSection() {
  const b = resume().basics;
  const body = h('div', { class: 'section-body' },
    h('div', { class: 'row' },
      textField('Full name', 'b.name', () => b.name, (v) => { b.name = v; }, { placeholder: 'Ada Lovelace' }),
      textField('Professional title', 'b.headline', () => b.headline, (v) => { b.headline = v; }, { placeholder: 'Staff Engineer' })),
    h('div', { class: 'row' },
      textField('Email', 'b.email', () => b.email, (v) => { b.email = v; }, { type: 'email', placeholder: 'you@example.com' }),
      textField('Phone', 'b.phone', () => b.phone, (v) => { b.phone = v; }, { type: 'tel', placeholder: '(555) 555-0100' })),
    h('div', { class: 'row' },
      textField('Location', 'b.location', () => b.location, (v) => { b.location = v; }, { placeholder: 'Austin, TX' }),
      textField('Website', 'b.website', () => b.website, (v) => { b.website = v; }, { placeholder: 'yoursite.com' })),
    h('div', { class: 'row' },
      textField('LinkedIn', 'b.linkedin', () => b.linkedin, (v) => { b.linkedin = v; }, { placeholder: 'linkedin.com/in/you' }),
      textField('GitHub', 'b.github', () => b.github, (v) => { b.github = v; }, { placeholder: 'github.com/you' })),
    textField('Summary', 'b.summary', () => b.summary, (v) => { b.summary = v; }, {
      rows: 5,
      placeholder: 'Two or three sentences on what you do and what you are known for.',
    }));

  return h('details', { class: 'section-block', open: true },
    h('summary', {}, h('span', { text: 'Basics' })),
    body);
}

function experienceSection() {
  return listSection({
    title: settings().sectionTitles.experience,
    list: resume().experience,
    create: emptyExperience,
    addLabel: '+ Add a role',
    empty: 'No roles yet. Add one, or import your existing resume.',
    itemLabel: (e, i) => e.role || e.company || `Role ${i + 1}`,
    fields: (e, i) => [
      h('div', { class: 'row' },
        textField('Job title', `exp${i}.role`, () => e.role, (v) => { e.role = v; afterTitleChange(); }),
        textField('Company', `exp${i}.company`, () => e.company, (v) => { e.company = v; afterTitleChange(); })),
      h('div', { class: 'row-3' },
        textField('Start', `exp${i}.start`, () => e.start, (v) => { e.start = v; }, { placeholder: 'Mar 2021' }),
        textField('End', `exp${i}.end`, () => e.end, (v) => { e.end = v; }, { placeholder: 'Jun 2024' }),
        h('label', { class: 'check' },
          h('input', {
            type: 'checkbox', checked: e.current,
            onChange: (event) => {
              pushHistory();
              e.current = event.target.checked;
              if (e.current) e.end = '';
              afterStructuralEdit();
            },
          }),
          h('span', { text: 'Current' }))),
      textField('Location', `exp${i}.location`, () => e.location, (v) => { e.location = v; }, { placeholder: 'Remote' }),
      textField('Highlights', `exp${i}.hl`, () => e.highlights.join('\n'), (v) => { e.highlights = v.split('\n'); }, {
        rows: 5,
        hint: 'One bullet per line.',
      }),
    ],
  });
}

function educationSection() {
  return listSection({
    title: settings().sectionTitles.education,
    list: resume().education,
    create: emptyEducation,
    addLabel: '+ Add education',
    itemLabel: (e, i) => e.school || `Education ${i + 1}`,
    fields: (e, i) => [
      textField('School', `edu${i}.school`, () => e.school, (v) => { e.school = v; afterTitleChange(); }),
      h('div', { class: 'row' },
        textField('Degree', `edu${i}.degree`, () => e.degree, (v) => { e.degree = v; }, { placeholder: 'B.S.' }),
        textField('Field of study', `edu${i}.field`, () => e.field, (v) => { e.field = v; }, { placeholder: 'Computer Science' })),
      h('div', { class: 'row' },
        textField('Start', `edu${i}.start`, () => e.start, (v) => { e.start = v; }, { placeholder: '2012' }),
        textField('End', `edu${i}.end`, () => e.end, (v) => { e.end = v; }, { placeholder: '2016' })),
      textField('Location', `edu${i}.location`, () => e.location, (v) => { e.location = v; }),
      textField('Details', `edu${i}.details`, () => e.details, (v) => { e.details = v; }, {
        rows: 2,
        hint: 'Honors, GPA, relevant coursework.',
      }),
    ],
  });
}

function projectsSection() {
  return listSection({
    title: settings().sectionTitles.projects,
    list: resume().projects,
    create: emptyProject,
    addLabel: '+ Add a project',
    itemLabel: (p, i) => p.name || `Project ${i + 1}`,
    fields: (p, i) => [
      h('div', { class: 'row' },
        textField('Name', `prj${i}.name`, () => p.name, (v) => { p.name = v; afterTitleChange(); }),
        textField('Your role', `prj${i}.role`, () => p.role, (v) => { p.role = v; })),
      textField('Link', `prj${i}.link`, () => p.link, (v) => { p.link = v; }, { placeholder: 'github.com/you/project' }),
      h('div', { class: 'row' },
        textField('Start', `prj${i}.start`, () => p.start, (v) => { p.start = v; }),
        textField('End', `prj${i}.end`, () => p.end, (v) => { p.end = v; })),
      textField('Highlights', `prj${i}.hl`, () => p.highlights.join('\n'), (v) => { p.highlights = v.split('\n'); }, {
        rows: 3,
        hint: 'One bullet per line.',
      }),
    ],
  });
}

function skillsSection() {
  return listSection({
    title: settings().sectionTitles.skills,
    list: resume().skills,
    create: emptySkillGroup,
    addLabel: '+ Add a skill group',
    empty: 'Group skills under labels like "Languages" or "Tools", or leave the label blank for a single list.',
    itemLabel: (g, i) => g.category || `Group ${i + 1}`,
    fields: (g, i) => [
      textField('Label', `skl${i}.cat`, () => g.category, (v) => { g.category = v; afterTitleChange(); }, { placeholder: 'Languages' }),
      textField('Skills', `skl${i}.items`, () => g.items.join(', '), (v) => { g.items = v.split(',').map((s) => s.trim()); }, {
        rows: 2,
        hint: 'Separate with commas.',
      }),
    ],
  });
}

function certificationsSection() {
  return listSection({
    title: settings().sectionTitles.certifications,
    list: resume().certifications,
    create: emptyCertification,
    addLabel: '+ Add a certification',
    itemLabel: (c, i) => c.name || `Certification ${i + 1}`,
    fields: (c, i) => [
      textField('Name', `crt${i}.name`, () => c.name, (v) => { c.name = v; afterTitleChange(); }),
      h('div', { class: 'row' },
        textField('Issuer', `crt${i}.issuer`, () => c.issuer, (v) => { c.issuer = v; }),
        textField('Date', `crt${i}.date`, () => c.date, (v) => { c.date = v; })),
    ],
  });
}

function awardsSection() {
  return listSection({
    title: settings().sectionTitles.awards,
    list: resume().awards,
    create: emptyAward,
    addLabel: '+ Add an award',
    itemLabel: (a, i) => a.name || `Award ${i + 1}`,
    fields: (a, i) => [
      textField('Name', `awd${i}.name`, () => a.name, (v) => { a.name = v; afterTitleChange(); }),
      h('div', { class: 'row' },
        textField('Issuer', `awd${i}.issuer`, () => a.issuer, (v) => { a.issuer = v; }),
        textField('Date', `awd${i}.date`, () => a.date, (v) => { a.date = v; })),
      textField('Description', `awd${i}.desc`, () => a.description, (v) => { a.description = v; }),
    ],
  });
}

/** Card headings mirror the entry's title, so refresh them as it is typed. */
let titleTimer = null;
function afterTitleChange() {
  afterEdit();
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => {
    for (const card of $('panel-edit').querySelectorAll('.card')) {
      const input = card.querySelector('input');
      const title = card.querySelector('.card-title');
      if (input && title && input.value.trim()) title.textContent = input.value.trim();
    }
  }, 400);
}

const SECTION_EDITORS = {
  experience: experienceSection,
  education: educationSection,
  projects: projectsSection,
  skills: skillsSection,
  certifications: certificationsSection,
  awards: awardsSection,
};

function renderEditPanel() {
  const panel = $('panel-edit');
  const scroll = panel.scrollTop;
  panel.innerHTML = '';

  if (isResumeEmpty(resume())) {
    panel.append(h('p', { class: 'empty-note' },
      'Start by importing the resume you already have — Claude will read it into the fields below. You can also load the sample to look around.'));
  }

  panel.append(basicsSection());
  // Editor order follows the resume's own section order.
  for (const key of settings().sectionOrder) {
    if (SECTION_EDITORS[key]) panel.append(SECTION_EDITORS[key]());
  }
  panel.scrollTop = scroll;
}

/* ================================================================== *
 * Design panel
 * ================================================================== */

const ACCENTS = ['#1f3a5f', '#0f5c4d', '#7a2e2e', '#4a3b7a', '#2f2f2f', '#0d5b7d'];

function slider(labelText, value, min, max, step, format, onInput) {
  const output = h('span', { class: 'slider-value', text: format(value) });
  const input = h('input', {
    type: 'range', min, max, step, value,
    onInput: (event) => {
      const next = Number(event.target.value);
      beginFieldEdit(`design.${labelText}`);
      onInput(next);
      output.textContent = format(next);
      afterEdit();
    },
    onChange: endFieldEdit,
  });
  return h('div', { class: 'slider-row' },
    h('div', {}, h('span', { class: 'field-label', text: labelText }), input),
    output);
}

function renderDesignPanel() {
  const panel = $('panel-design');
  const scroll = panel.scrollTop;
  const s = settings();
  panel.innerHTML = '';

  panel.append(h('span', { class: 'field-label', text: 'Template' }));
  panel.append(h('div', { class: 'theme-grid' },
    THEMES.map((theme) => h('button', {
      type: 'button',
      class: `theme-option ${s.theme === theme.key ? 'is-active' : ''}`,
      onClick: () => {
        pushHistory();
        s.theme = theme.key;
        afterStructuralEdit();
      },
    }, h('strong', { text: theme.label }), h('span', { text: theme.note })))));

  const colorInput = h('input', {
    type: 'color', value: s.accent,
    onInput: (event) => {
      beginFieldEdit('design.accent');
      s.accent = event.target.value;
      afterEdit();
      markActiveSwatch();
    },
    onChange: endFieldEdit,
  });

  const swatches = ACCENTS.map((color) => h('button', {
    type: 'button', class: 'swatch', 'data-color': color, style: `background:${color}`,
    'aria-label': `Accent ${color}`,
    onClick: () => {
      pushHistory();
      s.accent = color;
      colorInput.value = color;
      afterEdit();
      markActiveSwatch();
    },
  }));

  function markActiveSwatch() {
    for (const node of swatches) node.classList.toggle('is-active', node.dataset.color.toLowerCase() === s.accent.toLowerCase());
  }
  markActiveSwatch();

  panel.append(labelled('Accent colour', h('div', { class: 'swatches' }, colorInput, ...swatches)));

  panel.append(slider('Text size', s.fontSize, 8, 14, 0.25, (v) => `${v}pt`, (v) => { s.fontSize = v; }));
  panel.append(slider('Line spacing', s.lineHeight, 1, 2, 0.05, (v) => v.toFixed(2), (v) => { s.lineHeight = v; }));
  panel.append(slider('Space between sections', s.sectionGap, 4, 40, 1, (v) => `${v}px`, (v) => { s.sectionGap = v; }));
  panel.append(slider('Page margin', s.margin, 0.25, 1.5, 0.05, (v) => `${v.toFixed(2)}"`, (v) => { s.margin = v; }));

  const pageSelect = h('select', {
    onChange: (event) => {
      pushHistory();
      s.pageSize = event.target.value;
      afterEdit();
      if (state.autoZoom) fitZoom();
    },
  }, h('option', { value: 'Letter' }, 'US Letter (8.5 × 11 in)'),
     h('option', { value: 'A4' }, 'A4 (210 × 297 mm)'));
  pageSelect.value = s.pageSize;
  panel.append(labelled('Paper size', pageSelect));

  /* section order + titles */
  panel.append(h('span', { class: 'field-label', text: 'Sections' }));
  panel.append(h('span', { class: 'field-hint', text: 'Reorder sections and rename their headings. A section with no content is left out automatically.' }));

  const list = h('ul', { class: 'order-list' });
  s.sectionOrder.forEach((key, index) => {
    const meta = SECTIONS.find((section) => section.key === key);
    const titleInput = h('input', {
      type: 'text', value: s.sectionTitles[key] ?? meta.title,
      'aria-label': `${meta.title} heading`,
      onInput: (event) => {
        beginFieldEdit(`title.${key}`);
        s.sectionTitles[key] = event.target.value;
        afterEdit();
      },
      onChange: endFieldEdit,
    });

    const move = (delta) => {
      pushHistory();
      const [moved] = s.sectionOrder.splice(index, 1);
      s.sectionOrder.splice(index + delta, 0, moved);
      afterStructuralEdit();
    };

    list.append(h('li', { class: 'order-item' },
      titleInput,
      h('div', { class: 'card-tools' },
        h('button', { type: 'button', 'aria-label': 'Move section up', disabled: index === 0, onClick: () => move(-1) }, '↑'),
        h('button', { type: 'button', 'aria-label': 'Move section down', disabled: index === s.sectionOrder.length - 1, onClick: () => move(1) }, '↓'))));
  });
  panel.append(list);

  panel.append(h('button', {
    type: 'button', class: 'btn btn-subtle',
    onClick: () => {
      pushHistory();
      state.doc.settings = defaultSettings();
      afterStructuralEdit();
      if (state.autoZoom) fitZoom();
    },
  }, 'Reset design to defaults'));

  panel.scrollTop = scroll;
}

/* ================================================================== *
 * Ask Claude
 * ================================================================== */

function renderAIStatus() {
  const status = $('ai-status');
  if (state.config.aiEnabled) {
    status.hidden = true;
    return;
  }
  status.hidden = false;
  status.innerHTML =
    'AI editing is off because no API key is configured. Add <code>ANTHROPIC_API_KEY=sk-ant-…</code> to a <code>.env</code> file in the project folder and restart the server. Everything else — editing, design, PDF and DOCX export — works without it.';
  $('btn-apply').disabled = true;
  $('btn-tailor').disabled = true;
}

function showRevision({ changes, note }) {
  const box = $('ai-result');
  box.hidden = false;
  box.innerHTML = '';

  if (changes.length) {
    box.append(h('h3', { text: `${changes.length} change${changes.length === 1 ? '' : 's'} applied` }));
    box.append(h('ul', { class: 'change-list' },
      changes.map((change) => h('li', {},
        change.where ? h('span', { class: 'change-where', text: change.where }) : null,
        h('span', { class: 'change-what', text: change.what })))));
  } else {
    box.append(h('h3', { text: 'No changes made' }));
  }

  if (note) box.append(h('div', { class: 'ai-note', text: note }));
  box.append(h('button', {
    type: 'button', class: 'btn btn-subtle', style: 'margin-top:10px',
    onClick: () => {
      undo();
      box.hidden = true;
    },
  }, '↺ Undo these changes'));
}

async function runRevision(instruction, jobDescription) {
  if (!instruction.trim()) {
    toast('Describe what you would like changed first.', 'error');
    return;
  }
  setBusy('Claude is revising your resume…');
  try {
    const response = await api('/api/revise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resume: resume(), instruction, jobDescription }),
    });
    const result = await response.json();

    pushHistory();
    state.doc.resume = result.resume;
    renderAll();
    showRevision(result);
    toast(result.changes.length ? 'Resume updated.' : 'Claude made no changes.', 'ok');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    setBusy(null);
  }
}

/* ================================================================== *
 * Import
 * ================================================================== */

function openImport() {
  state.pendingFile = null;
  $('import-text').value = '';
  const zone = $('dropzone');
  zone.classList.remove('has-file', 'is-over');
  zone.querySelector('strong').textContent = 'Drop a file here';
  $('import-sub').textContent = state.config.aiEnabled
    ? 'Upload the resume you have now, or paste its text. Claude reads it into editable fields.'
    : 'Upload the resume you have now, or paste its text. Without an API key this uses a basic parser, so check the fields afterwards.';
  $('import-dialog').showModal();
}

function acceptFile(file) {
  if (!file) return;
  state.pendingFile = file;
  const zone = $('dropzone');
  zone.classList.add('has-file');
  zone.querySelector('strong').textContent = file.name;
}

async function runImport() {
  const text = $('import-text').value.trim();
  if (!state.pendingFile && !text) {
    toast('Choose a file or paste your resume text first.', 'error');
    return;
  }

  $('import-dialog').close();
  setBusy(state.config.aiEnabled ? 'Reading your resume…' : 'Parsing your resume…');

  try {
    let response;
    if (state.pendingFile) {
      const form = new FormData();
      form.append('file', state.pendingFile);
      response = await api('/api/import', { method: 'POST', body: form });
    } else {
      response = await api('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
    }

    const result = await response.json();
    pushHistory();
    state.doc.resume = result.resume;
    renderAll();

    if (result.method === 'ai') {
      toast('Resume imported. Check the fields, then ask Claude for changes.', 'ok');
    } else {
      toast('Imported with the basic parser — please check every field. Add an API key for accurate parsing.', '');
    }
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    setBusy(null);
    state.pendingFile = null;
  }
}

/* ================================================================== *
 * Export
 * ================================================================== */

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function filenameStem() {
  const name = resume().basics.name.trim();
  return name ? `${name.replace(/[^\w\s-]/g, '').replace(/\s+/g, '_')}_Resume` : 'Resume';
}

async function exportFile(kind) {
  setBusy(`Building your ${kind.toUpperCase()}…`);
  try {
    const response = await api(`/api/export/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resume: resume(), settings: settings() }),
    });
    downloadBlob(await response.blob(), `${filenameStem()}.${kind}`);
    toast(`${kind.toUpperCase()} downloaded.`, 'ok');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    setBusy(null);
  }
}

function saveJSON() {
  const blob = new Blob([JSON.stringify(state.doc, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${filenameStem()}.json`);
  toast('Saved. Open this file later to pick up where you left off.', 'ok');
}

async function openJSON(file) {
  try {
    state.doc = normalizeDocument(JSON.parse(await file.text()));
    state.history = [];
    state.future = [];
    renderAll();
    toast('Resume data loaded.', 'ok');
  } catch {
    toast('That file could not be read as saved resume data.', 'error');
  }
}

/* ================================================================== *
 * Wiring
 * ================================================================== */

function renderAll() {
  renderEditPanel();
  renderDesignPanel();
  updatePreview();
  updateHistoryButtons();
  saveLocal();
}

function switchTab(name) {
  for (const tab of document.querySelectorAll('.tab')) {
    const active = tab.dataset.tab === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  for (const panel of ['edit', 'ai', 'design']) $(`panel-${panel}`).hidden = panel !== name;
}

function wire() {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  }

  $('btn-import').addEventListener('click', openImport);
  $('btn-undo').addEventListener('click', undo);
  $('btn-redo').addEventListener('click', redo);
  $('btn-pdf').addEventListener('click', () => exportFile('pdf'));
  $('btn-docx').addEventListener('click', () => exportFile('docx'));

  /* File menu */
  const menu = $('menu-file');
  $('btn-file').addEventListener('click', (event) => {
    event.stopPropagation();
    menu.hidden = !menu.hidden;
    $('btn-file').setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', () => {
    menu.hidden = true;
    $('btn-file').setAttribute('aria-expanded', 'false');
  });
  menu.addEventListener('click', (event) => {
    const action = event.target.dataset?.action;
    if (!action) return;
    menu.hidden = true;
    if (action === 'sample') {
      pushHistory();
      state.doc.resume = normalizeDocument({ resume: SAMPLE_RESUME }).resume;
      renderAll();
      toast('Sample resume loaded.', 'ok');
    } else if (action === 'save-json') {
      saveJSON();
    } else if (action === 'open-json') {
      $('json-input').click();
    } else if (action === 'reset') {
      if (!confirm('Clear this resume and start over? Save your data first if you want to keep it.')) return;
      pushHistory();
      state.doc.resume = emptyResume();
      renderAll();
    }
  });

  $('json-input').addEventListener('change', (event) => {
    const [file] = event.target.files;
    if (file) openJSON(file);
    event.target.value = '';
  });

  /* Import dialog */
  const zone = $('dropzone');
  const fileInput = $('file-input');
  zone.addEventListener('click', () => fileInput.click());
  zone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', (event) => acceptFile(event.target.files[0]));
  for (const type of ['dragenter', 'dragover']) {
    zone.addEventListener(type, (event) => {
      event.preventDefault();
      zone.classList.add('is-over');
    });
  }
  for (const type of ['dragleave', 'drop']) {
    zone.addEventListener(type, (event) => {
      event.preventDefault();
      zone.classList.remove('is-over');
    });
  }
  zone.addEventListener('drop', (event) => acceptFile(event.dataTransfer?.files?.[0]));
  $('import-go').addEventListener('click', runImport);
  $('import-cancel').addEventListener('click', () => $('import-dialog').close());

  /* Ask Claude */
  $('ai-presets').addEventListener('click', (event) => {
    const preset = event.target.dataset?.preset;
    if (!preset) return;
    $('ai-instruction').value = preset;
    $('ai-instruction').focus();
  });
  $('btn-apply').addEventListener('click', () => {
    runRevision($('ai-instruction').value, $('ai-jd').value);
  });
  $('btn-tailor').addEventListener('click', () => {
    const jd = $('ai-jd').value.trim();
    if (!jd) {
      toast('Paste the job posting first.', 'error');
      return;
    }
    const extra = $('ai-instruction').value.trim();
    runRevision(
      `Tailor this resume to the job posting: re-emphasise the experience I already have that matches what they are asking for, and use their terminology where it genuinely describes my work.${extra ? ` Also: ${extra}` : ''}`,
      jd
    );
  });
  $('ai-jd').addEventListener('input', (event) => {
    $('jd-badge').hidden = !event.target.value.trim();
  });

  /* Zoom */
  $('zoom-in').addEventListener('click', () => setZoom(state.zoom + 0.1));
  $('zoom-out').addEventListener('click', () => setZoom(state.zoom - 0.1));
  $('zoom-fit').addEventListener('click', fitZoom);
  window.addEventListener('resize', () => {
    if (state.autoZoom) fitZoom();
  });

  /* Shortcuts */
  document.addEventListener('keydown', (event) => {
    const meta = event.metaKey || event.ctrlKey;
    if (!meta) return;
    if (event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    } else if (event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveJSON();
    }
  });
}

async function init() {
  bootstrapFrame();
  wire();

  try {
    const response = await fetch('/api/config');
    state.config = await response.json();
  } catch {
    /* keep the defaults; the panels will still render */
  }
  renderAIStatus();
  if (!state.config.pdfAvailable) {
    $('btn-pdf').title = 'Chrome or Chromium is not installed on this machine, so PDF export is unavailable. DOCX still works.';
  }

  const restored = loadLocal();
  renderAll();
  fitZoom();

  if (restored) toast('Picked up where you left off.', '');
  else if (isResumeEmpty(resume())) openImport();
}

init();
