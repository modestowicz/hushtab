#!/usr/bin/env node
// @ts-check
'use strict';

// Reads the same 3 facts from 5 plant pages of each of 2 catalogues, with WebFetch, with `hushtab open`, and with
// `hushtab open` plus a site file per catalogue, in fresh headless Claude Code sessions. See bench/README.md. Usage:
//   DISPLAY=:99 node bench/catalogue.js [--modes webfetch,open,open-site] [--repeats 1]

const fs = require('fs');
const path = require('path');
const claude = require('./claude');
const { userDir, loadSites, siteFor } = require('../lib/sites');

/**
 * USDA zones from `lo` to `hi`, as a range ("5a-9b", "5 to 9") or a list ("5a, 5b, ..., 9b"); other text between
 * them fails, so "5-8 (heat zone 9)" is not 5 to 9. @param {number} lo @param {number} hi
 */
const zones = (lo, hi) => new RegExp(`\\b${lo}[ab]?(?:[\\s,\\-–]|to|through|\\d{1,2}[ab]?)*\\b${hi}[ab]?\\b`, 'i');
/**
 * A height from `lo` to `hi` feet: in feet, also as NCSU writes it ("1 ft. 0 in. - 2 ft. 0 in."), in inches, or in cm
 * as Gardenia gives them (30 cm a foot). Only a few characters between the numbers, so "1 m tall, spreads 2 ft" fails.
 * @param {number} lo @param {number} hi
 */
const range = (lo, hi) => new RegExp([[lo, hi], [lo * 12, hi * 12], [lo * 30, hi * 30]].map(([a, b]) => `\\b${a}(?:\\D{1,8}0\\b)?\\D{1,8}${b}\\b`).join('|'));

// Values as the pages showed them on 2026-11-26. summary.json, report.md and the console use the label only.
const TASKS = [
  { label: 'ncsu 1', url: 'https://plants.ces.ncsu.edu/plants/lavandula-angustifolia/', expect: { hardiness: [zones(5, 9)], light: [/full sun/i], height: [range(1, 2)] } },
  { label: 'ncsu 2', url: 'https://plants.ces.ncsu.edu/plants/hosta/', expect: { hardiness: [zones(3, 9)], light: [/shade/i], height: [/2\D+6\s*in|2\.5|30\s*in/i] } },
  { label: 'ncsu 3', url: 'https://plants.ces.ncsu.edu/plants/echinacea-purpurea/', expect: { hardiness: [zones(3, 8)], light: [/full sun/i], height: [range(3, 4)] } },
  { label: 'ncsu 4', url: 'https://plants.ces.ncsu.edu/plants/hydrangea-macrophylla/', expect: { hardiness: [zones(6, 11)], light: [/shade/i], height: [range(3, 6)] } },
  { label: 'ncsu 5', url: 'https://plants.ces.ncsu.edu/plants/buxus-sempervirens/', expect: { hardiness: [zones(5, 8)], light: [/full sun/i], height: [range(5, 20)] } },
  // Cloudflare: curl with a browser User-Agent gets 403 (NCSU gets 200).
  { label: 'gardenia 1', url: 'https://www.gardenia.net/plant/lavandula-angustifolia-hidcote-lavender', expect: { hardiness: [zones(5, 9)], light: [/full sun/i], height: [range(1, 2)] } },
  { label: 'gardenia 2', url: 'https://www.gardenia.net/plant/hosta-francee-plantain-lily', expect: { hardiness: [zones(3, 9)], light: [/shade/i], height: [range(1, 2)] } },
  { label: 'gardenia 3', url: 'https://www.gardenia.net/plant/echinacea-purpurea-magnus-coneflower', expect: { hardiness: [zones(3, 8)], light: [/full sun/i], height: [range(2, 3)] } },
  { label: 'gardenia 4', url: 'https://www.gardenia.net/plant/hydrangea-macrophylla-endless-summer', expect: { hardiness: [zones(4, 9)], light: [/partial sun/i], height: [range(3, 5)] } },
  { label: 'gardenia 5', url: 'https://www.gardenia.net/plant/buxus-sempervirens-suffruticosa-boxwood', expect: { hardiness: [zones(5, 8)], light: [/full sun/i, /shade/i], height: [range(2, 3)] } },
];
const FIELDS = /** @type {const} */ (['hardiness', 'light', 'height']);

const sitesDir = path.join(__dirname, 'sites');
const siteFiles = fs.readdirSync(sitesDir).filter(f => f.endsWith('.md'));

/** User site files other than the bench ones whose match fits a task page: they would change what a mode reads. @param {string} dir */
const foreignSites = dir => loadSites([dir]).sites
  .filter(s => !siteFiles.includes(path.basename(s.file)) && TASKS.some(t => siteFor([s], t.url)))
  .map(s => path.basename(s.file));

/** Throws when a site file in `dir` applies to the task pages: the modes without site files must not get one. @param {string} dir */
function checkNoSites(dir = userDir) {
  const found = [...siteFiles.filter(f => fs.existsSync(path.join(dir, f))), ...foreignSites(dir)];
  if (found.length) throw new Error(`site files for the bench pages in ${dir}: ${found.join(', ')}; move them away and run again`);
}

/** @type {string | null} where installSites copied the files, so removeSites never deletes a file it did not copy */
let installed = null;

/**
 * Copies the bench site files to `dir`. Copies nothing when one of the names is already there, or when another
 * site file there matches a task page. @param {string} dir
 */
function installSites(dir = userDir) {
  const taken = siteFiles.filter(f => fs.existsSync(path.join(dir, f)));
  if (taken.length) throw new Error(`${dir} already has ${taken.join(', ')}: not overwriting it; move it away and run again`);
  const foreign = foreignSites(dir);
  if (foreign.length) throw new Error(`site files for the bench pages in ${dir}: ${foreign.join(', ')}; move them away and run again`);
  fs.mkdirSync(dir, { recursive: true });
  // Set first: after a failed copy, removeSites still removes the ones copied (none of the names existed).
  installed = dir;
  for (const f of siteFiles) fs.copyFileSync(path.join(sitesDir, f), path.join(dir, f), fs.constants.COPYFILE_EXCL);
}

function removeSites() {
  if (installed == null) return;
  for (const f of siteFiles) fs.rmSync(path.join(installed, f), { force: true });
  installed = null;
}

const open = { line: 'Use hushtab to read the page.', tools: 'Bash', allowed: 'Bash(hushtab:*)', cli: 'hushtab' };
/** @type {Record<string, import('./claude').ModeConfig>} */
const MODES = {
  webfetch: { line: 'Use the WebFetch tool.', tools: 'WebFetch', allowed: 'WebFetch', before: () => checkNoSites() },
  open: { ...open, before: () => checkNoSites() },
  // Same prompt as open: the site file applies through its match.
  'open-site': { ...open, before: () => installSites(), after: removeSites },
};

/** @type {import('./claude').Bench} */
const BENCH = {
  title: 'Catalogue benchmark',
  one: 'page',
  many: 'pages',
  note: 'Tokens are summed over every model a session used: WebFetch reads the page through a separate Haiku call.',
  score: {
    key: 'meanFields',
    label: 'Mean fields correct (of 3)',
    column: 'Fields',
    mode: runs => runs.length ? +(runs.reduce((s, r) => s + r.fields, 0) / runs.length).toFixed(1) : null,
    run: r => r.fields,
  },
};

/** @param {typeof TASKS[number]} task @param {string} mode */
const prompt = (task, mode) => `Open this page: ${task.url}
${MODES[mode].line}
Answer from the page only. For this plant, give its USDA hardiness zones, its light or sun exposure, and its height.
Reply with only a JSON object {"hardiness": "...", "light": "...", "height": "..."}, no other text.`;

/** @param {any} v */
const asText = v => typeof v === 'string' ? v : JSON.stringify(v);

/** The fields of the reply's JSON object that match all their regexes; a missing or null field scores 0. @param {string} answer @param {typeof TASKS[number]} task */
function scorer(answer, task) {
  const a = claude.findJson(answer, v => v != null && typeof v === 'object' && FIELDS.some(f => Object.hasOwn(v, f)));
  if (a == null) return { fields: 0, failed: 'answer not JSON' };
  return { fields: FIELDS.filter(f => task.expect[f].every(re => re.test(asText(a[f])))).length };
}

/** @param {any[]} runs @param {any} before @param {any} after */
const modeStats = (runs, before, after) => claude.modeStats(BENCH, runs, before, after);
/** @param {any} summary */
const report = summary => claude.report(BENCH, summary);

module.exports = { TASKS, scorer, modeStats, report, checkNoSites, installSites, removeSites, siteFiles, sitesDir };

if (require.main === module) {
  for (const sig of /** @type {const} */ (['SIGINT', 'SIGTERM'])) process.on(sig, () => { removeSites(); process.exit(128 + (sig === 'SIGINT' ? 2 : 15)); });
  claude.main({ bench: BENCH, modes: MODES, tasks: TASKS, prompt, scorer, argv: process.argv.slice(2) })
    .catch(e => { removeSites(); console.error(e.message); process.exit(1); });
}
