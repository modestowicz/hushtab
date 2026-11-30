// @ts-check
'use strict';

/**
 * Google Chrome through Patchright's public API. Each action returns the page tree taken after it settles.
 * Targets are the refs of the latest `ariaSnapshotJSON({ mode: 'ai' })`.
 */

const fs = require('fs');
const { chromium } = require('patchright-core');

const settleQuietMs = 500;
const settleMaxMs = 5_000;

/** @typedef {{ message?: string, url: string, title: string, tree: any }} Result */

/** @param {number} ms */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** @param {string} profileDir */
async function launch(profileDir) {
  // The profile holds cookies and sign-ins.
  fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(profileDir, 0o700);
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome',
    headless: false,
    viewport: null,
    // Patchright turns the sandbox off unless this is true.
    chromiumSandbox: process.env.HUSHTAB_NO_SANDBOX !== '1',
  });
  let closed = false;
  context.on('close', () => closed = true);
  // Every action ends: the server queue waits for it.
  context.setDefaultTimeout(30_000);
  if (!context.pages().length)
    await context.newPage();

  // A new tab becomes the current one, so a link that opens a new tab is followed.
  let active = context.pages().at(-1);
  context.on('page', page => active = page);
  const current = () => {
    if (!active || active.isClosed())
      active = context.pages().at(-1);
    const page = active;
    if (!page)
      throw new Error('no open tab: run open <url>');
    return page;
  };

  /** @param {import('patchright-core').Page} page */
  const tree = page => page.ariaSnapshotJSON({ mode: 'ai' });

  /** @param {string} [message] @returns {Promise<Result>} */
  async function result(message) {
    const page = current();
    return { ...(message ? { message } : {}), url: page.url(), title: await page.title(), tree: await tree(page) };
  }

  /** Waits for load, then until the tree is unchanged for 500 ms, at most 5 s. */
  async function settle() {
    const end = Date.now() + settleMaxMs;
    let last, since = Date.now();
    while (Date.now() < end) {
      const page = current();
      // readyState, not waitForLoadState: a page restored from the back-forward cache fires no load event.
      const loaded = await page.evaluate(() => document.readyState === 'complete').catch(() => false);
      // A navigation in progress destroys the context mid-snapshot: count it as a change.
      const now = loaded ? await tree(page).then(t => JSON.stringify(t), () => undefined) : undefined;
      if (now === undefined || now !== last) {
        last = now;
        since = Date.now();
      } else if (Date.now() - since >= settleQuietMs) {
        return;
      }
      await sleep(100);
    }
  }

  /** @param {string} ref */
  async function locate(ref) {
    // Only a ref: anything else would be read as a selector chain (`e1 >> css=body`).
    if (!/^(f\d+)?e\d+$/.test(ref))
      throw new Error(`invalid ref ${ref}: run snapshot for current refs`);
    const locator = current().locator(`aria-ref=${ref}`);
    if (!await locator.count().catch(() => 0))
      throw new Error(`ref ${ref} not found: run snapshot for current refs`);
    return locator;
  }

  /** @param {() => Promise<unknown>} action @param {string} [message] */
  async function act(action, message) {
    await action();
    await settle();
    return result(message);
  }

  return {
    /** @param {string} url */
    open: async url => {
      // No file: or other local schemes: a remote server would hand out its own files.
      if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol))
        throw new Error(`not an http(s) URL: ${url}`);
      return act(() => current().goto(url, { waitUntil: 'load' }));
    },
    /** @param {string} ref */
    click: async ref => {
      const locator = await locate(ref);
      return act(() => locator.click());
    },
    /** @param {string} ref @param {string} text @param {boolean} [submit] */
    fill: async (ref, text, submit) => {
      const locator = await locate(ref);
      return act(async () => {
        await locator.fill(text);
        if (submit === true)
          await locator.press('Enter');
      });
    },
    /** @param {string} ref @param {string} value */
    select: async (ref, value) => {
      const locator = await locate(ref);
      return act(() => locator.selectOption(value));
    },
    /** @param {string} key */
    press: key => act(() => current().keyboard.press(key)),
    back: async () => {
      const page = current();
      const url = page.url();
      // A page restored from the back-forward cache fires no load event.
      if (await page.goBack({ waitUntil: 'commit' }) || page.url() !== url)
        return act(async () => {});
      const opener = await page.opener();
      if (!opener)
        throw new Error('no page to go back to');
      await page.close();
      active = opener;
      await opener.bringToFront();
      return act(async () => {}, 'tab closed, back to the tab that opened it');
    },
    snapshot: () => result(),
    /** The image inside each link, by link `href`: the page tree has no image sources. */
    thumbs: async () => ({
      thumbs: await current().evaluate(() => {
        /** @type {Record<string, string>} */
        const map = {};
        let n = 0;
        for (const img of document.querySelectorAll('a[href] img')) {
          // The raw attribute, as the page tree's link `url` has it.
          const href = /** @type {string} */ (/** @type {Element} */ (img.closest('a[href]')).getAttribute('href'));
          const src = /** @type {HTMLImageElement} */ (img).currentSrc || /** @type {HTMLImageElement} */ (img).src;
          // Capped, so a huge page does not send a huge reply.
          if (n >= 200)
            break;
          if (!Object.hasOwn(map, href) && /^https?:/.test(src)) {
            map[href] = src;
            n++;
          }
        }
        return map;
      }),
    }),
    closed: () => closed,
    close: () => context.close(),
  };
}

module.exports = { launch };
