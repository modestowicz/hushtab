#!/usr/bin/env node
// @ts-check
'use strict';

// Compares Claude Code's WebFetch tool with `hushtab open` by reading each page in a fresh headless
// Claude Code session. See bench/README.md. Usage:
//   DISPLAY=:99 node bench/web-fetch.js [--modes webfetch,open] [--repeats 1]

const claude = require('./claude');

// The answers must stay the same over time. summary.json, report.md and the console use the label only.
const TASKS = [
  { label: 't1 (article)', url: 'https://en.wikipedia.org/wiki/Markdown', question: 'Who created Markdown, and in which year?', expect: [/Gruber/i, /2004/] },
  { label: 't2 (table)', url: 'https://nodejs.org/en/about/previous-releases', question: 'What is the codename of Node.js 22?', expect: [/Jod/i] },
  // Cloudflare: curl with a browser User-Agent gets 403 "Attention Required!".
  { label: 't3 (bot check)', url: 'https://www.crunchbase.com/organization/anthropic', question: 'What is the legal name of the company?', expect: [/Anthropic PBC/i] },
];

/** @type {Record<string, import('./claude').ModeConfig>} */
const MODES = {
  webfetch: { line: 'Use the WebFetch tool.', tools: 'WebFetch', allowed: 'WebFetch' },
  open: { line: 'Use hushtab to read the page.', tools: 'Bash', allowed: 'Bash(hushtab:*)', cli: 'hushtab' },
};

/** @type {import('./claude').Bench} */
const BENCH = {
  title: 'Web fetch benchmark',
  one: 'task',
  many: 'tasks',
  note: 'Tokens are summed over every model a session used: WebFetch reads the page through a separate Haiku call.',
  score: {
    key: 'correct',
    label: 'Correct answers (of runs)',
    column: 'Correct',
    mode: runs => runs.filter(r => r.correct).length,
    run: r => r.correct ? 'yes' : 'no',
  },
};

/** @param {typeof TASKS[number]} task @param {string} mode */
const prompt = (task, mode) => `Open this page: ${task.url}
${MODES[mode].line}
Answer from the page only: ${task.question}
Reply with only a JSON object {"answer": "..."}, no other text.`;

/** The `answer` string of the reply's JSON object. @param {string} text @returns {string | null} */
const findAnswer = text => claude.findJson(text, v => typeof v?.answer === 'string')?.answer ?? null;

/** Correct when the answer parses and matches every regex of the task. @param {string} answer @param {{ expect: RegExp[] }} task */
function scorer(answer, task) {
  const a = findAnswer(answer);
  if (a == null) return { correct: false, failed: 'answer not JSON' };
  return { correct: task.expect.every(re => re.test(a)) };
}

/** @param {any[]} runs @param {any} before @param {any} after */
const modeStats = (runs, before, after) => claude.modeStats(BENCH, runs, before, after);
/** @param {any} summary */
const report = summary => claude.report(BENCH, summary);

module.exports = { TASKS, scorer, modeStats, report };

if (require.main === module) {
  claude.main({ bench: BENCH, modes: MODES, tasks: TASKS, prompt, scorer, argv: process.argv.slice(2) })
    .catch(e => { console.error(e.message); process.exit(1); });
}
