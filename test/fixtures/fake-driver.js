// @ts-check
'use strict';

// Preloaded with `node -r`: FAKE_DRIVER=missing hides patchright-core, FAKE_DRIVER=old makes it report 1.0.0.
const Module = require('module');
const resolve = /** @type {any} */ (Module)._resolveFilename;
/** @type {any} */ (Module)._resolveFilename = function (/** @type {string} */ request, /** @type {any[]} */ ...rest) {
  if (request.startsWith('patchright-core')) {
    if (process.env.FAKE_DRIVER === 'missing')
      throw Object.assign(new Error(`Cannot find module '${request}'`), { code: 'MODULE_NOT_FOUND' });
    if (process.env.FAKE_DRIVER === 'old' && request === 'patchright-core/package.json')
      return require.resolve('./fake-driver.json');
  }
  return resolve.call(this, request, ...rest);
};
