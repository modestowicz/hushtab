// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { findReject } = require('../lib/consent');

const page = (/** @type {any[]} */ ...body) => [{ role: 'generic', ref: 'e1', children: body }];
const button = (/** @type {string} */ name, /** @type {string} */ ref) => ({ role: 'button', name, ref });

test('consent: a CMP dialog gets its reject button found', () => {
  const tree = page(
    { role: 'main', ref: 'e2', children: [{ role: 'heading', name: 'News', level: 1, ref: 'e3' }] },
    { role: 'dialog', name: 'We value your privacy', ref: 'e4', children: [button('Accept all', 'e5'), { role: 'generic', children: [button('  Reject   all ', 'e6')] }] },
  );
  assert.deepStrictEqual(findReject(tree), { ref: 'e6', name: 'Reject all' });
});

test('consent: iframes, regions, other languages and the last top-level block', () => {
  assert.deepStrictEqual(findReject(page({ role: 'iframe', ref: 'e2', children: ['Używamy ciasteczek', button('ODRZUĆ WSZYSTKIE', 'f1e3')] })), { ref: 'f1e3', name: 'ODRZUĆ WSZYSTKIE' });
  assert.deepStrictEqual(findReject(page({ role: 'region', name: 'Cookies', ref: 'e2', children: [button('Alle ablehnen', 'e3')] })), { ref: 'e3', name: 'Alle ablehnen' });
  assert.deepStrictEqual(findReject(page({ role: 'main', ref: 'e2', children: ['text'] }, { role: 'generic', ref: 'e3', children: ['Nous utilisons des cookies', button('Tout refuser', 'e4')] })), { ref: 'e4', name: 'Tout refuser' });
});

test('consent: a normal "Decline invitation" button, or a "Decline" outside the containers, is left alone', () => {
  assert.strictEqual(findReject(page({ role: 'dialog', ref: 'e2', children: [button('Decline invitation', 'e3')] })), undefined);
  assert.strictEqual(findReject(page({ role: 'main', ref: 'e2', children: [{ role: 'form', ref: 'e3', children: [button('Decline', 'e4')] }] }, { role: 'contentinfo', ref: 'e5', children: ['footer'] })), undefined);
  assert.strictEqual(findReject(page({ role: 'main', ref: 'e2', children: [button('Decline', 'e3')] })), undefined, 'main as the last block');
  assert.strictEqual(findReject(page({ role: 'alertdialog', name: 'Decline the invitation?', ref: 'e2', children: [button('Decline', 'e3'), button('Cancel', 'e4')] })), undefined, 'a confirmation, not a cookie banner');
  assert.strictEqual(findReject([{ role: 'main', ref: 'e2', children: [{ role: 'generic', children: ['cookie recipes', button('Decline', 'e3')] }] }]), undefined, 'a tree that is only main');
  assert.strictEqual(findReject(page({ role: 'banner', ref: 'e2' }, { role: 'generic', ref: 'e3', children: [{ role: 'main', ref: 'e4', children: ['privacy', button('Deny', 'e5')] }] })), undefined, 'a last block holding main');
  const banner = { role: 'dialog', name: 'Cookie settings', ref: 'e2', children: [button('Accept all', 'e3'), button('Reject all', 'e4')] };
  assert.strictEqual(findReject(page(banner), 'e3'), undefined, 'the agent clicked inside the banner');
  assert.strictEqual(findReject(page({ ...banner, ariaHidden: true })), undefined, 'a hidden banner');
  assert.strictEqual(findReject([]), undefined);
});
