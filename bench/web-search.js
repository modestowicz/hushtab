#!/usr/bin/env node
// @ts-check
'use strict';

// Compares Claude Code's WebSearch tool with `hushtab-cli search` by running each search as a fresh headless
// Claude Code session. See bench/README.md. Usage:
//   DISPLAY=:99 node bench/web-search.js [--modes websearch,search] [--repeats 1]

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
// summary.json, report.md and the console use the label. The raw streams still hold the text.
const QUERIES = [
  { label: 'q1 (npm package)', text: 'patchright npm package' },
  { label: 'q2 (release date)', text: 'Node.js 24 LTS release date' },
  { label: 'q3 (local places)', text: 'best hiking trails near Kraków' },
];
const MODEL = 'opus';
const RUN_TIMEOUT_MS = 10 * 60_000;
// Denies every tool call that --allowedTools does not pre-approve, without asking.
const PERMISSION_MODE = 'dontAsk';

/** @typedef {'websearch' | 'search'} Mode */
/** @type {Record<Mode, { line: string, tools: string, allowed: string, cli?: string }>} */
const MODES = {
  websearch: { line: 'Use the WebSearch tool.', tools: 'WebSearch', allowed: 'WebSearch' },
  // No engine named: the `search` command picks it.
  search: { line: 'Use hushtab-cli to search the web.', tools: 'Bash', allowed: 'Bash(hushtab-cli:*)', cli: 'hushtab-cli' },
};

/** @param {string} query @param {Mode} mode */
const prompt = (query, mode) => `Search for: ${query}
${MODES[mode].line}
Look only at the first page of results. Reply with only a JSON array of every result on it, as [{"title": "...", "url": "..."}], no other text.`;

/** @param {any} w */
const limitWindow = w => w ? { utilization: w.utilization, resetsAt: w.resetsAt } : null;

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

/**
 * Parses one stream-json run.
 * @param {string[]} lines
 */
function parseRun(lines) {
  /** @type {any} */ let init = null;
  /** @type {any} */ let result = null;
  /** @type {any} */ let limits = null;
  /** @type {Record<string, number>} */ const tools = {};
  for (const line of lines) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type === 'system' && e.subtype === 'init') init = e;
    else if (e.type === 'result') result = e;
    else if (e.type === 'rate_limit_event' && e.rate_limit_info?.unifiedWindows) limits = e.rate_limit_info.unifiedWindows;
    else if (e.type === 'assistant') {
      for (const c of e.message?.content ?? []) if (c.type === 'tool_use') tools[c.name] = (tools[c.name] ?? 0) + 1;
    }
  }
  // Summed over every model of the session: `usage` has only the main model, but WebSearch runs its search
  // through a separate Haiku call that only the per-model totals show.
  const perModel = Object.values(result?.modelUsage ?? result?.model_usage_since_last_result ?? {});
  const u = result?.usage ?? {};
  const tokens = perModel.length ? {
    input: perModel.reduce((s, m) => s + (m.inputTokens ?? 0), 0),
    cacheCreation: perModel.reduce((s, m) => s + (m.cacheCreationInputTokens ?? 0), 0),
    cacheRead: perModel.reduce((s, m) => s + (m.cacheReadInputTokens ?? 0), 0),
    output: perModel.reduce((s, m) => s + (m.outputTokens ?? 0), 0),
  } : {
    input: u.input_tokens ?? 0,
    cacheCreation: u.cache_creation_input_tokens ?? 0,
    cacheRead: u.cache_read_input_tokens ?? 0,
    output: u.output_tokens ?? 0,
  };
  /** @type {string | null} */ let failed = null;
  let items = 0;
  if (!result) failed = 'no result event';
  else if (result.is_error) failed = `error: ${result.subtype}`;
  else {
    const list = findArray(String(result.result ?? ''));
    // Google's display breadcrumbs ("https://site.com › path") are not links: new URL() rejects their spaced host.
    if (list) items = new Set(list.map(r => r?.url).filter(u => typeof u === 'string' && /^https?:\/\//.test(u) && URL.canParse(u))).size;
    else failed = 'answer not JSON';
  }
  return {
    version: init?.claude_code_version ?? null,
    // Counts, not names: the report is committed.
    plugins: {
      thirdParty: (init?.plugins ?? []).filter((/** @type {any} */ p) => !p.name.startsWith('cc-plugin-')).length,
      builtin: (init?.plugins ?? []).filter((/** @type {any} */ p) => p.name.startsWith('cc-plugin-')).length,
    },
    // Only connected servers add tools; pending or needs-auth ones are listed in init too.
    mcpServers: (init?.mcp_servers ?? []).filter((/** @type {any} */ s) => s.status === 'connected').map((/** @type {any} */ s) => s.name),
    durationMs: result?.duration_ms ?? null,
    durationApiMs: result?.duration_api_ms ?? null,
    turns: result?.num_turns ?? null,
    costUsd: result?.total_cost_usd ?? 0,
    tokens: { ...tokens, total: tokens.input + tokens.cacheCreation + tokens.cacheRead + tokens.output },
    tools,
    // null when the run gave no result event or no denial list: not reported, not zero.
    denials: result?.permission_denials?.length ?? null,
    items,
    failed,
    fiveHour: limitWindow(limits?.five_hour),
    sevenDay: limitWindow(limits?.seven_day),
  };
}

/**
 * @param {string[]} args
 * @param {{ cwd: string, env?: NodeJS.ProcessEnv }} opts
 * @returns {Promise<{ stdout: string, wallMs: number, timedOut: boolean, code: number | null }>}
 */
function runClaude(args, opts) {
  return new Promise(resolve => {
    const t0 = Date.now();
    // detached: own process group, so a timeout also kills the Bash-tool children (a hung hushtab-cli).
    const child = spawn('claude', args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ['ignore', 'pipe', 'inherit'], detached: true });
    let stdout = '';
    let timedOut = false;
    child.stdout.on('data', d => { stdout += d; });
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-(child.pid ?? 0), 'SIGKILL'); } catch { child.kill('SIGKILL'); }
    }, RUN_TIMEOUT_MS);
    const done = (/** @type {number | null} */ code) => { clearTimeout(timer); resolve({ stdout, wallMs: Date.now() - t0, timedOut, code }); };
    child.on('error', e => { console.error(`claude: ${e.message}`); done(null); });
    child.on('close', done);
  });
}

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));

async function probe() {
  const cwd = tempDir();
  const { stdout } = await runClaude(['-p', 'Reply OK', '--model', 'haiku', '--tools', '', '--permission-mode', PERMISSION_MODE, '--output-format', 'stream-json', '--verbose', '--no-session-persistence'], { cwd });
  fs.rmSync(cwd, { recursive: true, force: true });
  const r = parseRun(stdout.split('\n'));
  return { fiveHour: r.fiveHour, sevenDay: r.sevenDay, costUsd: r.costUsd };
}

/** @param {Mode} mode @returns {Promise<string | null>} reason the mode cannot run */
async function precheck(mode) {
  if (MODES[mode].cli === 'hushtab-cli') {
    if (spawnSync('google-chrome', ['--version']).status !== 0) return 'google-chrome is not installed';
    if (!process.env.DISPLAY) return 'DISPLAY is not set';
  }
  return null;
}

/** @param {any} before @param {any} after @param {'fiveHour' | 'sevenDay'} key */
function delta(before, after, key) {
  const b = before?.[key], a = after?.[key];
  if (b?.utilization == null || a?.utilization == null) return null;
  if (b.resetsAt !== a.resetsAt) return 'invalid: window reset';
  return Math.round((a.utilization - b.utilization) * 100);
}

/** @param {number[]} xs */
const mean = xs => xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null;

/** @param {any[]} runs @param {any} before @param {any} after */
function modeStats(runs, before, after) {
  // Runs killed before their result event (timeouts) have no duration, tokens or cost: left out of those numbers.
  const done = runs.filter(r => r.durationMs != null);
  return {
    runs: runs.length,
    failed: runs.filter(r => r.failed).length,
    noResult: runs.length - done.length,
    meanWallMs: mean(runs.map(r => r.wallMs)),
    meanDurationMs: mean(done.map(r => r.durationMs)),
    meanItems: runs.length ? +(runs.reduce((s, r) => s + r.items, 0) / runs.length).toFixed(1) : null,
    meanTokens: Object.fromEntries(['input', 'cacheCreation', 'cacheRead', 'output', 'total'].map(k => [k, mean(done.map(r => r.tokens[k]))])),
    totalCostUsd: +done.reduce((s, r) => s + r.costUsd, 0).toFixed(4),
    fiveHourDelta: delta(before, after, 'fiveHour'),
    sevenDayDelta: delta(before, after, 'sevenDay'),
  };
}

/** @param {any} v */
const fmt = v => v == null ? '-' : typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : String(v);
/** @param {any} v */
const pp = v => typeof v === 'number' ? `${v} pp` : fmt(v);

/** @param {any} summary */
function report(summary) {
  const modes = Object.keys(summary.modes);
  const ran = modes.filter(m => summary.modes[m].stats);
  /** @param {string} label @param {(s: any) => any} get */
  const row = (label, get) => `| ${label} | ${ran.map(m => fmt(get(summary.modes[m].stats))).join(' | ')} |`;
  const out = [
    '# Web search benchmark',
    '',
    `- Date: ${summary.date}`,
    `- Model: ${summary.model}`,
    `- Claude Code: ${fmt(summary.version)}`,
    `- Plugins: ${summary.plugins ? `${summary.plugins.thirdParty} third-party, ${summary.plugins.builtin} built-in` : 'none'}`,
    `- MCP servers: ${summary.mcpServers.join(', ') || 'none'}`,
    `- Queries (${summary.repeats} repeat each): ${summary.queries.map((/** @type {string} */ q) => `\`${q}\``).join(', ')}`,
    '',
    '## Per mode',
    '',
    'Duration, token and cost numbers leave out runs with no result event (killed at the timeout). Tokens are summed over every model a session used: WebSearch runs its search through a separate Haiku call.',
    '',
    `| | ${ran.join(' | ')} |`,
    `|---|${ran.map(() => '---').join('|')}|`,
    row('Runs (failed, no result)', s => `${s.runs} (${s.failed}, ${s.noResult})`),
    row('Mean wall time, ms', s => s.meanWallMs),
    row('Mean `duration_ms`', s => s.meanDurationMs),
    row('Mean items', s => s.meanItems),
    row('Mean input tokens', s => s.meanTokens.input),
    row('Mean cache creation tokens', s => s.meanTokens.cacheCreation),
    row('Mean cache read tokens', s => s.meanTokens.cacheRead),
    row('Mean output tokens', s => s.meanTokens.output),
    row('Mean total tokens', s => s.meanTokens.total),
    row('Total cost, USD', s => s.totalCostUsd),
    `| 5-hour usage delta | ${ran.map(m => pp(summary.modes[m].stats.fiveHourDelta)).join(' | ')} |`,
    `| 7-day usage delta | ${ran.map(m => pp(summary.modes[m].stats.sevenDayDelta)).join(' | ')} |`,
    '',
    '## Per run',
    '',
    '| Mode | Query | Wall ms | `duration_ms` | Turns | Tool calls | Denied tool calls | Items | Total tokens | Cost USD | Failed |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const m of ran) {
    for (const r of summary.modes[m].runs) {
      const tools = Object.entries(r.tools).map(([k, v]) => `${k} ${v}`).join(', ') || '-';
      out.push(`| ${m} | ${r.query} | ${fmt(r.wallMs)} | ${fmt(r.durationMs)} | ${fmt(r.turns)} | ${tools} | ${fmt(r.denials)} | ${r.items} | ${fmt(r.tokens.total)} | ${fmt(r.costUsd)} | ${r.failed ?? ''} |`);
    }
  }
  const skipped = modes.filter(m => summary.modes[m].skipped);
  if (skipped.length) out.push('', '## Skipped modes', '', ...skipped.map(m => `- ${m}: ${summary.modes[m].skipped}`));
  return out.join('\n') + '\n';
}

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {{ modes: Mode[], repeats: number }} */
  const opts = { modes: ['websearch', 'search'], repeats: 1 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--modes') opts.modes = /** @type {Mode[]} */ (argv[++i].split(','));
    else if (argv[i] === '--repeats') opts.repeats = Number(argv[++i]);
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  for (const m of opts.modes) if (!Object.hasOwn(MODES, m)) throw new Error(`unknown mode: ${m}`);
  if (!(opts.repeats >= 1)) throw new Error('--repeats must be 1 or more');
  return opts;
}

/** Written after every mode, so a crash in a later batch keeps the finished ones. @param {any} summary @param {string} dir */
function save(summary, dir) {
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'report.md'), report(summary));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outDir = path.join(__dirname, 'results', new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(outDir, { recursive: true });
  const skill = fs.readFileSync(path.join(root, 'skills/hushtab-cli/SKILL.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');
  const binDir = tempDir();
  fs.symlinkSync(path.join(root, 'bin', 'hushtab-cli.js'), path.join(binDir, 'hushtab-cli'));

  /** @type {any} */
  const summary = { date: new Date().toISOString(), model: MODEL, version: null, plugins: null, mcpServers: [], queries: QUERIES.map(q => q.label), repeats: opts.repeats, modes: {} };
  for (const mode of opts.modes) {
    const reason = await precheck(mode);
    if (reason) {
      console.log(`${mode}: skipped, ${reason}`);
      summary.modes[mode] = { skipped: reason };
      continue;
    }
    const cfg = MODES[mode];
    const env = { ...process.env };
    if (cfg.cli) env.PATH = `${binDir}${path.delimiter}${process.env.PATH}`;
    // Not needed by any mode, and the streams are saved to disk.
    delete env.HUSHTAB_URL; delete env.HUSHTAB_TOKEN;
    const before = await probe();
    const runs = [];
    let n = 0;
    for (let rep = 0; rep < opts.repeats; rep++) {
      for (const { label: query, text } of QUERIES) {
        n++;
        const cwd = tempDir();
        const args = ['-p', prompt(text, mode), '--model', MODEL, '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--max-turns', '40', '--tools', cfg.tools, '--allowedTools', cfg.allowed, '--permission-mode', PERMISSION_MODE];
        if (cfg.cli) args.push('--append-system-prompt', skill);
        console.log(`${mode} ${n}: ${query}`);
        const run = await runClaude(args, { cwd, env });
        fs.writeFileSync(path.join(outDir, `${mode}-${n}.jsonl`), run.stdout);
        if (cfg.cli) spawnSync(cfg.cli, ['close'], { cwd, env, stdio: 'ignore', timeout: 60_000 });
        fs.rmSync(cwd, { recursive: true, force: true });
        const parsed = parseRun(run.stdout.split('\n'));
        if (run.timedOut) parsed.failed = 'timeout';
        summary.version ??= parsed.version;
        summary.plugins ??= parsed.plugins;
        for (const s of parsed.mcpServers) if (!summary.mcpServers.includes(s)) summary.mcpServers.push(s);
        const { version, plugins, mcpServers, fiveHour, sevenDay, ...rest } = parsed;
        runs.push({ query, wallMs: run.wallMs, exitCode: run.code, ...rest });
        console.log(`  ${run.wallMs} ms, ${parsed.items} items, ${parsed.tokens.total} tokens${parsed.failed ? `, failed: ${parsed.failed}` : ''}`);
      }
    }
    const after = await probe();
    summary.modes[mode] = { permissionMode: PERMISSION_MODE, probes: { before, after }, stats: modeStats(runs, before, after), runs };
    save(summary, outDir);
  }
  save(summary, outDir);
  fs.rmSync(binDir, { recursive: true, force: true });
  console.log(`Wrote ${path.relative(root, outDir)}/summary.json and report.md`);
}

module.exports = { parseRun, modeStats, report };

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
