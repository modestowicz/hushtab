// @ts-check
'use strict';

/**
 * Google Chrome through Patchright's public API. Each action returns the page tree taken after it settles.
 * Targets are the refs of the latest `ariaSnapshotJSON({ mode: 'ai' })`.
 */

const fs = require('fs');
const { chromium } = require('patchright-core');
const { exifDate } = require('./exif');

const settleQuietMs = 500;
const settleMaxMs = 5_000;
const maxImageBytes = 20 * 1024 * 1024;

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

  /** @param {string} url */
  const checkUrl = url => {
    // No file: or other local schemes: a remote server would hand out its own files.
    if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol))
      throw new Error(`not an http(s) URL: ${url}`);
  };

  /** @param {string} ref */
  const checkRef = ref => {
    // Only a ref: anything else would be read as a selector chain (`e1 >> css=body`).
    if (!/^(f\d+)?e\d+$/.test(ref))
      throw new Error(`invalid ref ${ref}: run snapshot for current refs`);
  };

  /** @param {string} ref */
  async function locate(ref) {
    checkRef(ref);
    const locator = current().locator(`aria-ref=${ref}`);
    if (!await locator.count().catch(() => 0))
      throw new Error(`ref ${ref} not found: run snapshot for current refs`);
    return locator;
  }

  /** @type {WeakMap<import('patchright-core').Page, Promise<import('patchright-core').CDPSession>>} */
  const sessions = new WeakMap();

  /**
   * The bytes of an image the page already loaded, from its resources: no request. Undefined when not there or not readable.
   * @param {import('patchright-core').Page} page @param {string} url
   * @returns {Promise<{ data: Buffer, type: string } | undefined>}
   */
  async function loadedResource(page, url) {
    try {
      let session = sessions.get(page);
      if (!session) {
        session = context.newCDPSession(page).then(async s => (await s.send('Page.enable'), s));
        sessions.set(page, session);
      }
      const cdp = await session;
      /** @param {any} tree @returns {{ frameId: string, mimeType: string } | undefined} */
      const find = tree => {
        const found = tree.resources.find((/** @type {any} */ r) => r.url === url);
        return found ? { frameId: tree.frame.id, mimeType: found.mimeType } : tree.childFrames?.map(find).find(Boolean);
      };
      const res = find((await cdp.send('Page.getResourceTree')).frameTree);
      if (!res)
        return;
      const { content, base64Encoded } = await cdp.send('Page.getResourceContent', { frameId: res.frameId, url });
      // Text content (SVG) is already decoded by Chrome, so not the original bytes: path 2 gets those.
      return base64Encoded ? { data: Buffer.from(content, 'base64'), type: res.mimeType } : undefined;
    } catch {
      // Made again next time; detached, so failed sessions do not pile up on the page.
      sessions.get(page)?.then(s => s.detach()).catch(() => {});
      sessions.delete(page);
    }
  }

  /**
   * The bytes of a new image request from the page, as an `<img>` would make it (not attached to the DOM).
   * @param {import('patchright-core').Page} page @param {string} url
   */
  async function imageRequest(page, url) {
    /** @param {import('patchright-core').Request} r */
    const first = r => {
      while (r.redirectedFrom())
        r = /** @type {import('patchright-core').Request} */ (r.redirectedFrom());
      return r.url();
    };
    // Not a redirect: the final response of the chain that started at `url`. 304 is a revalidated cache entry.
    const redirect = (/** @type {number} */ s) => s >= 300 && s < 400 && s !== 304;
    const waiting = page.waitForResponse(r => first(r.request()) === url && !redirect(r.status()), { timeout: 30_000 })
      .catch(() => { throw new Error('no response in 30 s'); });
    // A failed request (blocked, DNS, reset) ends at once with its cause; its own timeout never settles.
    const failed = page.waitForEvent('requestfailed', { predicate: r => first(r) === url, timeout: 30_000 })
      .then(r => { throw new Error(`request failed: ${r.failure()?.errorText}`); }, () => new Promise(() => {}));
    waiting.catch(() => {});
    failed.catch(() => {});
    await page.evaluate(u => { new Image().src = u; }, url);
    const response = await Promise.race([waiting, failed]);
    if (!response.ok() && response.status() !== 304)
      throw new Error(`HTTP ${response.status()}`);
    if (Number(response.headers()['content-length']) > maxImageBytes)
      throw new Error('image over 20 MB');
    return { data: await response.body(), type: (response.headers()['content-type'] ?? '').split(';')[0].trim() };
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
      checkUrl(url);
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
    /**
     * URL and natural size of the images at these refs: the page tree has no image sources.
     * A ref of another element (a link around a photo) gives the largest image inside it.
     * A ref that no longer resolves, or has no `img` with an http(s) URL, is left out.
     * @param {string[]} refs
     */
    imageinfo: async (...refs) => {
      if (refs.length > 200)
        throw new Error('imageinfo takes at most 200 refs');
      refs.forEach(checkRef);
      const page = current();
      const found = await Promise.all(refs.map(async ref => {
        const locator = page.locator(`aria-ref=${ref}`);
        // count first, and a short timeout: evaluate on a missing ref waits for the element.
        if (!await locator.count().catch(() => 0))
          return;
        const info = await locator.evaluate(imageInfo, undefined, { timeout: 2_000 }).catch(() => undefined);
        return info && /** @type {const} */ ([ref, info]);
      }));
      return { images: Object.fromEntries(found.filter(e => e !== undefined)) };
    },
    /**
     * One image as the current tab gets it: from the page's own resources, else as an image request from the page.
     * Resized to at most `max` px as a JPEG when `max` is not empty. Nothing is added to the page.
     * @param {string} url @param {string} max
     */
    save: async (url, max) => {
      checkUrl(url);
      if (max !== '' && !(/^\d{2,4}$/.test(max) && Number(max) >= 16 && Number(max) <= 4096))
        throw new Error(`invalid max ${max}: a whole number from 16 to 4096`);
      const page = current();
      // Without the fragment: requests and resources never have one.
      const parsed = new URL(url);
      parsed.hash = '';
      const href = parsed.href;
      const { data, type } = await loadedResource(page, href) ?? await imageRequest(page, href);
      if (!type.startsWith('image/'))
        throw new Error(`not an image: ${type}`);
      if (data.length > maxImageBytes)
        throw new Error('image over 20 MB');
      const date = exifDate(data);
      const base64 = data.toString('base64');
      const out = await page.evaluate(decode, { data: base64, type, max: Number(max) });
      if (max && !out)
        throw new Error(`cannot decode ${type}`);
      return {
        data: out?.data ?? base64,
        type: out?.data ? 'image/jpeg' : type,
        ...out ? { width: out.width, height: out.height } : {},
        ...date ? { date } : {},
      };
    },
    closed: () => closed,
    close: () => context.close(),
  };
}

/**
 * Runs in the page on one element. The URL is the largest srcset candidate, else the lazy source over a placeholder, else the loaded one.
 * @param {Element} img
 * @returns {{ url: string, width?: number, height?: number } | undefined}
 */
function imageInfo(img) {
  if (!(img instanceof HTMLImageElement)) {
    // A link or button around images: its largest rendered one, else the first (lazy ones may not be rendered yet).
    // The recursive call works in the page: a named function expression sees its own name.
    let best, bestArea = 0;
    for (const el of img.querySelectorAll('img')) {
      const info = imageInfo(el);
      if (!info)
        continue;
      const { width, height } = el.getBoundingClientRect();
      if (!best || width * height > bestArea)
        [best, bestArea] = [info, width * height];
    }
    return best;
  }
  const attr = (/** @type {Element} */ el, /** @type {string} */ name) => el.getAttribute(name)?.trim() || undefined;
  /** @param {string | undefined} set */
  const parse = set => {
    /** @type {{ url: string, w?: number, x: number }[]} */
    const found = [];
    // As the HTML parser: a URL is a run of non-spaces (commas allowed, so CDN URLs like `w_400,c_fill` stay whole).
    for (const [, raw, rest] of (set ?? '').matchAll(/[\s,]*(\S+)([^,]*)/g)) {
      const url = raw.replace(/,+$/, '');
      // A URL that ended in a comma has no descriptors; what follows starts the next candidate.
      const desc = raw.endsWith(',') ? '' : rest.trim();
      const m = desc.match(/^(\d+(?:\.\d+)?)([wx])$/);
      if (url && !url.startsWith('data:') && (m || !desc))
        found.push(m?.[2] === 'w' ? { url, w: Number(m[1]), x: 1 } : { url, x: Number(m?.[1] ?? 1) });
    }
    return found;
  };
  /** @type {{ url: string, w?: number, x: number }[]} */
  const candidates = [];
  const sources = img.parentElement instanceof HTMLPictureElement ? [...img.parentElement.querySelectorAll('source')] : [];
  // A source for another screen size may be another crop.
  for (const el of [...sources.filter(s => !s.media || matchMedia(s.media).matches), img]) {
    // data-srcset: a lazy loader's, while srcset still holds a placeholder.
    const own = parse(attr(el, 'srcset'));
    candidates.push(...own.length ? own : parse(attr(el, 'data-srcset')));
  }
  const widths = candidates.filter(c => c.w);
  const best = widths.length
    ? widths.reduce((a, b) => (b.w ?? 0) > (a.w ?? 0) ? b : a)
    : candidates.reduce((/** @type {typeof candidates[0] | undefined} */ a, b) => !a || b.x > a.x ? b : a, undefined);
  const src = attr(img, 'src');
  const placeholder = !src || src.startsWith('data:') || (img.complete && img.naturalWidth === 1 && img.naturalHeight === 1);
  const lazySrc = attr(img, 'data-src') ?? attr(img, 'data-lazy-src') ?? attr(img, 'data-original');
  // A placeholder with no real source behind it (a spacer) is no image.
  const raw = best?.url ?? (placeholder ? lazySrc : img.currentSrc || src);
  if (!raw)
    return;
  let url;
  try {
    url = new URL(raw, document.baseURI);
  } catch {
    return;
  }
  if (!/^https?:$/.test(url.protocol))
    return;

  const loaded = img.complete && img.naturalWidth > 1 ? [img.naturalWidth, img.naturalHeight] : undefined;
  const w = Number(attr(img, 'width')), h = Number(attr(img, 'height'));
  const attrs = w > 0 && h > 0 ? [w, h] : undefined;
  const ratio = loaded ?? attrs;
  // The natural size of a srcset image is divided by its density, so the descriptor gives the real width,
  // and with `x` candidates, the loaded one's natural size times the chosen density gives its size.
  // `src` is the 1x candidate when no candidate claims 1x (as the HTML spec says), unless it is a placeholder.
  const sameSet = [...placeholder || candidates.some(c => !c.w && c.x === 1) ? [] : [src], ...candidates.map(c => c.url)].some(u => {
    try {
      return new URL(/** @type {string} */ (u), document.baseURI).href === img.currentSrc;
    } catch {
      return false;
    }
  });
  const size = best?.w ? ratio && [best.w, Math.round(best.w * ratio[1] / ratio[0])]
    : loaded && (url.href === img.currentSrc || sameSet) ? loaded.map(n => Math.round(n * (best?.x ?? 1)))
    : !loaded ? attrs?.map(n => Math.round(n * (best?.x ?? 1))) : undefined;
  return { url: url.href, ...size ? { width: size[0], height: size[1] } : {} };
}

/**
 * Runs in the page: decodes the bytes as a Blob (same-origin, so the canvas is never tainted).
 * Without `max`, gives the size; with it, a JPEG whose longer side is at most `max` (never enlarged). Undefined when it cannot decode.
 * @param {{ data: string, type: string, max: number }} input
 * @returns {Promise<{ width: number, height: number, data?: string } | undefined>}
 */
async function decode({ data, type, max }) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type }));
  } catch {
    return;
  }
  const { width, height } = bitmap;
  if (!max) {
    bitmap.close();
    return { width, height };
  }
  const scale = Math.min(1, max / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'));
  // JPEG has no alpha: transparent parts turn white, not black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  const url = await new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(/** @type {string} */ (reader.result));
    reader.readAsDataURL(blob);
  });
  return { width: w, height: h, data: url.slice(url.indexOf(',') + 1) };
}

module.exports = { launch };
