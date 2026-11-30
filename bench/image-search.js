#!/usr/bin/env node
// @ts-check
'use strict';

// Compares Claude Code's WebSearch and WebFetch tools with `hushtab images` by running each image search as a
// fresh headless Claude Code session. See bench/README.md. Usage:
//   DISPLAY=:99 node bench/image-search.js [--modes web,images] [--repeats 1]

const { spawnSync } = require('child_process');
const claude = require('./claude');

// summary.json, report.md and the console use the label. The raw streams still hold the text.
const QUERIES = [
  { label: 'q1 (animal)', text: 'a red fox in snow' },
  { label: 'q2 (landmark)', text: 'the Eiffel Tower at night' },
  { label: 'q3 (product)', text: 'a Raspberry Pi 5 board' },
];

/** @type {Record<string, import('./claude').ModeConfig>} */
const MODES = {
  web: { line: 'Use the WebSearch and WebFetch tools.', tools: 'WebSearch,WebFetch', allowed: 'WebSearch,WebFetch' },
  // The agent views an image as the skill says: download its thumbnail, then Read the file. The cwd keeps files in the run's temp dir.
  images: { line: 'Use hushtab to search for images. To look at an image, download its thumbnail into the current directory with curl and Read the file.', tools: 'Bash,Read', allowed: 'Bash(hushtab:*),Bash(curl:*),Read', cli: 'hushtab' },
};

/** @type {import('./claude').Bench} */
const BENCH = {
  title: 'Image search benchmark',
  one: 'query',
  many: 'queries',
  note: 'Tokens are summed over every model a session used: WebSearch and WebFetch run a separate Haiku call. Correct: the answer\'s URL serves an image (`content-type: image/*`).',
  score: {
    key: 'correct',
    label: 'Image URLs (of runs)',
    column: 'Image URL',
    mode: runs => runs.filter(r => r.correct).length,
    run: r => r.correct ? 'yes' : 'no',
  },
};

/** @param {{ text: string }} query @param {string} mode */
const prompt = (query, mode) => `Find a photo of ${query.text}.
${MODES[mode].line}
Check that the image shows it. Reply with only a JSON object {"image": "<direct URL of the image file>"}, no other text.`;

/** The content type the URL serves, or '' when it fails. Only the first KB is asked for; a server that ignores Range may hit the time limit, but curl still reports the type. @param {string} url */
function contentType(url) {
  const r = spawnSync('curl', ['-fsSL', '--max-time', '20', '-r', '0-1023', '-A', 'Mozilla/5.0', '-o', '/dev/null', '-w', '%{content_type}', '--', url], { encoding: 'utf-8' });
  return r.stdout?.trim() ?? '';
}

/** @param {string} answer */
function scorer(answer) {
  const url = claude.findJson(answer, v => typeof v?.image === 'string')?.image;
  if (typeof url !== 'string' || !/^https?:\/\//.test(url) || !URL.canParse(url))
    return { correct: false, failed: 'answer has no image URL' };
  return { correct: /^image\//i.test(contentType(url)) };
}

/** @param {string[]} lines */
const parseRun = lines => claude.scored(claude.parseRun(lines), scorer);
/** @param {any[]} runs @param {any} before @param {any} after */
const modeStats = (runs, before, after) => claude.modeStats(BENCH, runs, before, after);
/** @param {any} summary */
const report = summary => claude.report(BENCH, summary);

module.exports = { parseRun, modeStats, report, scorer };

if (require.main === module) {
  claude.main({ bench: BENCH, modes: MODES, tasks: QUERIES, prompt, scorer, argv: process.argv.slice(2) })
    .catch(e => { console.error(e.message); process.exit(1); });
}
