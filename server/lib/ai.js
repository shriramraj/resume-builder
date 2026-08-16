/**
 * Claude-powered resume understanding and editing.
 *
 * Two jobs: turn the raw text of an existing resume into structured data, and
 * apply a plain-English editing instruction to that data. Both use structured
 * outputs so the response is guaranteed to match the resume schema.
 */

import Anthropic from '@anthropic-ai/sdk';
import { RESUME_JSON_SCHEMA, REVISION_JSON_SCHEMA, normalizeResume } from '../../shared/schema.js';

const MODEL = 'claude-opus-5';
const MAX_TOKENS = 32000;

let client = null;

export function isAIEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

function getClient() {
  if (!isAIEnabled()) {
    const err = new Error(
      'No ANTHROPIC_API_KEY is set, so AI editing is unavailable. Add the key to a .env file in the project root and restart the server.'
    );
    err.status = 503;
    throw err;
  }
  client ??= new Anthropic();
  return client;
}

/**
 * The rule that matters most in this app: Claude may rewrite how something is
 * said, never what is claimed. A resume that invents a job or a metric is worse
 * than useless to the person sending it out.
 */
const TRUTHFULNESS = `Never invent facts. You may reword, reorder, condense, expand on, or reframe what the resume already says, but you must not add employers, job titles, dates, degrees, certifications, tools, or metrics that are not supported by the source. If an instruction asks for something the resume does not support — "add five years of Kubernetes experience", "make me a director", "add numbers to every bullet" — do the part you legitimately can, leave the rest alone, and say so in your note. Inventing credentials would put the person's job search and reputation at risk.`;

const STRUCTURE_SYSTEM = `You convert the raw text of a resume into structured data.

You are transcribing, not editing. Preserve the person's own wording for summaries and bullet points, including their phrasing and terminology. Fix only what is plainly an artifact of text extraction: words split across lines, duplicated whitespace, stray bullet glyphs, and headings whose letters got spaced out.

Guidance on specific fields:
- Bullet points go in "highlights", one accomplishment per string, with no leading bullet character.
- Dates stay in whatever format the resume used ("Mar 2021", "03/2021", "2021"). If a role has no end date because it is ongoing, leave "end" empty and set "current" to true.
- A line like "Senior Engineer, Acme Corp" splits into role and company.
- Skills that the resume grouped under labels keep those labels as the category. Skills listed without grouping go in a single group with an empty category.
- Content that does not fit any field — volunteering, publications, languages spoken — goes in the summary only if it was already part of the summary; otherwise leave it out rather than forcing it somewhere wrong.
- Use an empty string for any field the resume does not mention. Never write "N/A", "Unknown", or a placeholder.

${TRUTHFULNESS}`;

const REVISE_SYSTEM = `You are a resume editor. You receive a resume as structured data and an instruction from the person whose resume it is, and you return the complete revised resume.

${TRUTHFULNESS}

How to edit well:
- Return the entire resume, including untouched sections. Anything you omit is deleted.
- Change only what the instruction calls for. Leave unrelated wording, ordering, and formatting exactly as you found it.
- Strong resume bullets lead with a concrete action and name a result. Where the source already contains a number or an outcome, keep it — do not round it away or make it vaguer.
- Prefer the person's own vocabulary over generic resume filler. "Led", "built", "cut", "shipped" beat "spearheaded", "leveraged", "utilized", "synergized".
- When asked to shorten, cut the weakest material rather than trimming every line into fragments.
- When asked to tailor to a job description, surface the relevant experience the person actually has: reorder, re-emphasise, and adopt the posting's terminology where it genuinely describes their work. Do not claim experience they lack.

Record every edit in "changes" — one entry per edit, naming where it landed and what changed. Use "note" for anything the person should know: parts of the instruction you did not carry out and why, assumptions you made, or a spot they should check.`;

/** Turns SDK failures into messages that make sense to someone using the app. */
function friendlyError(error) {
  if (error instanceof Anthropic.AuthenticationError) {
    return Object.assign(new Error('The Anthropic API key was rejected. Check ANTHROPIC_API_KEY in your .env file.'), { status: 401 });
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return Object.assign(new Error('This API key does not have access to the model. Check the key\'s workspace and permissions.'), { status: 403 });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return Object.assign(new Error('Rate limited by the Anthropic API. Wait a moment and try again.'), { status: 429 });
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return Object.assign(new Error('Could not reach the Anthropic API. Check your network connection.'), { status: 502 });
  }
  if (error instanceof Anthropic.APIError) {
    return Object.assign(new Error(`Anthropic API error: ${error.message}`), { status: error.status || 502 });
  }
  return error;
}

/** Runs a request and returns the parsed JSON payload from the response. */
async function requestJSON({ system, prompt, schema }) {
  const anthropic = getClient();
  let message;
  try {
    // Streaming keeps a long request from tripping the SDK's HTTP timeout;
    // finalMessage() still hands back the complete response.
    const stream = anthropic.messages.stream({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system,
      messages: [{ role: 'user', content: prompt }],
      output_config: {
        effort: 'high',
        format: { type: 'json_schema', schema },
      },
    });
    message = await stream.finalMessage();
  } catch (error) {
    throw friendlyError(error);
  }

  if (message.stop_reason === 'refusal') {
    throw Object.assign(
      new Error('Claude declined to process this content. If it came from a file, check that you uploaded the right one.'),
      { status: 422 }
    );
  }
  if (message.stop_reason === 'max_tokens') {
    throw Object.assign(
      new Error('The resume was too long to process in one pass. Try importing fewer pages, or split it up.'),
      { status: 413 }
    );
  }

  const text = message.content.find((block) => block.type === 'text')?.text;
  if (!text) throw new Error('Claude returned an empty response. Try again.');

  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Claude returned a response that could not be read as JSON. Try again.');
  }
}

/**
 * @param {string} text plain text of an existing resume
 * @returns {Promise<object>} the resume in structured form
 */
export async function structureResume(text) {
  const source = String(text || '').trim();
  if (!source) throw Object.assign(new Error('There is no text to import.'), { status: 400 });

  const parsed = await requestJSON({
    system: STRUCTURE_SYSTEM,
    schema: RESUME_JSON_SCHEMA,
    prompt: `Here is the text of a resume, extracted from a file. Convert it to structured data.\n\n<resume_text>\n${source}\n</resume_text>`,
  });
  return normalizeResume(parsed);
}

/**
 * @param {object} args
 * @param {object} args.resume         current resume data
 * @param {string} args.instruction    what the person asked for, in plain English
 * @param {string} [args.jobDescription] posting to tailor towards
 * @returns {Promise<{resume: object, changes: Array<{where: string, what: string}>, note: string}>}
 */
export async function reviseResume({ resume, instruction, jobDescription }) {
  const ask = String(instruction || '').trim();
  if (!ask) throw Object.assign(new Error('Tell me what you would like changed.'), { status: 400 });

  const jd = String(jobDescription || '').trim();
  const prompt = [
    'Here is the current resume:',
    '',
    '<resume>',
    JSON.stringify(normalizeResume(resume), null, 2),
    '</resume>',
    ...(jd
      ? ['', 'Here is the job posting this resume is being sent to:', '', '<job_description>', jd, '</job_description>']
      : []),
    '',
    'Apply this instruction:',
    '',
    '<instruction>',
    ask,
    '</instruction>',
  ].join('\n');

  const result = await requestJSON({
    system: REVISE_SYSTEM,
    schema: REVISION_JSON_SCHEMA,
    prompt,
  });

  return {
    resume: normalizeResume(result.resume),
    changes: Array.isArray(result.changes)
      ? result.changes
          .map((c) => ({ where: String(c?.where || '').trim(), what: String(c?.what || '').trim() }))
          .filter((c) => c.what)
      : [],
    note: String(result.note || '').trim(),
  };
}
