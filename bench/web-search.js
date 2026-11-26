#!/usr/bin/env node
// @ts-check
'use strict';

// Compares Claude Code's WebSearch tool with `hushtab search` by running each search as a fresh headless
// Claude Code session. See bench/README.md. Usage:
//   DISPLAY=:99 node bench/web-search.js [--modes websearch,search] [--repeats 1]

const claude = require('./claude');

// summary.json, report.md and the console use the label. The raw streams still hold the text.
const QUERIES = [
  { label: 'q1 (npm package)', text: 'patchright npm package' },
  { label: 'q2 (release date)', text: 'Node.js 24 LTS release date' },
  { label: 'q3 (local places)', text: 'best hiking trails near Kraków' },
];

/** @type {Record<string, import('./claude').ModeConfig>} */
const MODES = {
  websearch: { line: 'Use the WebSearch tool.', tools: 'WebSearch', allowed: 'WebSearch' },
  // No engine named: the `search` command picks it.
  search: { line: 'Use hushtab to search the web.', tools: 'Bash', allowed: 'Bash(hushtab:*)', cli: 'hushtab' },
};

/** @type {import('./claude').Bench} */
const BENCH = {
  title: 'Web search benchmark',
  one: 'query',
  many: 'queries',
  note: 'Tokens are summed over every model a session used: WebSearch runs its search through a separate Haiku call.',
  score: {
    key: 'meanItems',
    label: 'Mean items',
    column: 'Items',
    mode: runs => runs.length ? +(runs.reduce((s, r) => s + r.items, 0) / runs.length).toFixed(1) : null,
    run: r => r.items,
  },
};

/** @param {{ text: string }} query @param {string} mode */
const prompt = (query, mode) => `Search for: ${query.text}
${MODES[mode].line}
Look only at the first page of results. Reply with only a JSON array of every result on it, as [{"title": "...", "url": "..."}], no other text.`;

/**
 * The answer's JSON array: a fenced ```json block if there is one, else the first `[`...`]` span that parses
 * as an array (prose or markdown links around it may hold brackets too).
 * @param {string} text
 * @returns {any[] | null}
 */
function findArray(text) {
  const fenced = text.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/);
  if (fenced) text = fenced[1];
  for (let start = text.indexOf('['); start >= 0; start = text.indexOf('[', start + 1)) {
    for (let end = text.lastIndexOf(']'); end > start; end = text.lastIndexOf(']', end - 1)) {
      try {
        const v = JSON.parse(text.slice(start, end + 1));
        if (Array.isArray(v)) return v;
      } catch {}
    }
  }
  return null;
}

/** Distinct http(s) URLs in the answer. @param {string} answer */
function scorer(answer) {
  const list = findArray(answer);
  if (!list) return { items: 0, failed: 'answer not JSON' };
  // Google's display breadcrumbs ("https://site.com › path") are not links: new URL() rejects their spaced host.
  return { items: new Set(list.map(r => r?.url).filter(u => typeof u === 'string' && /^https?:\/\//.test(u) && URL.canParse(u))).size };
}

/** @param {string[]} lines */
const parseRun = lines => claude.scored(claude.parseRun(lines), scorer);
/** @param {any[]} runs @param {any} before @param {any} after */
const modeStats = (runs, before, after) => claude.modeStats(BENCH, runs, before, after);
/** @param {any} summary */
const report = summary => claude.report(BENCH, summary);

module.exports = { parseRun, modeStats, report };

if (require.main === module) {
  claude.main({ bench: BENCH, modes: MODES, tasks: QUERIES, prompt, scorer, argv: process.argv.slice(2) })
    .catch(e => { console.error(e.message); process.exit(1); });
}
