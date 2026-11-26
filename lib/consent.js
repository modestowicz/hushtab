// @ts-check
'use strict';

/** Button names that reject cookies, matched as the whole name, case-insensitive. */
const rejectNames = [
  'Reject all', 'Reject', 'Decline', 'Decline all', 'Deny', 'Only necessary', 'Necessary only', 'Use necessary cookies only', 'Refuse all',
  'Odrzuć wszystkie', 'Odrzuć',
  'Alle ablehnen', 'Ablehnen',
  'Tout refuser', 'Refuser',
  'Rechazar todo', 'Rechazar',
].map(n => n.toLowerCase());

// Where consent banners live; a button elsewhere ("Decline invitation" in a form) is left alone.
const containers = new Set(['dialog', 'alertdialog', 'region', 'banner', 'iframe']);

// The container must speak of cookies, so "Decline" in a confirmation dialog or a friend request is left alone.
const cookieWords = /cookie|ciastecz|consent|zgod[ay]|privacy|prywatno|datenschutz|einwillig|confidentialit|consentement|privacidad|consentimiento/i;

/** @param {any} n @returns {string} */
const text = n => typeof n === 'string' ? n : typeof n !== 'object' || n.ariaHidden ? '' : [n.name, n.text, ...(n.children ?? []).map(text)].filter(Boolean).join(' ');

/** @param {any} n @param {string} ref @returns {boolean} */
const holds = (n, ref) => typeof n === 'object' && (n.ref === ref || (n.children ?? []).some((/** @type {any} */ c) => holds(c, ref)));

/** @param {any} n @returns {boolean} */
const holdsMain = n => typeof n === 'object' && (n.role === 'main' || (n.children ?? []).some(holdsMain));

/** @param {any} n @returns {{ ref: string, name: string } | undefined} */
function rejectButton(n) {
  // A hidden subtree is a closed banner left in the page.
  if (typeof n !== 'object' || n.ariaHidden)
    return;
  const name = (n.name ?? '').replace(/\s+/g, ' ').trim();
  if (n.role === 'button' && n.ref && rejectNames.includes(name.toLowerCase()))
    return { ref: n.ref, name };
  for (const c of n.children ?? []) {
    const found = rejectButton(c);
    if (found)
      return found;
  }
}

/** @param {any} container @param {string} [clicked] */
const inBanner = (container, clicked) =>
  cookieWords.test(text(container)) && !(clicked && holds(container, clicked)) ? rejectButton(container) : undefined;

/**
 * The cookie reject button of a page tree (`ariaSnapshotJSON`): inside a consent container, or in the last top-level block,
 * that mentions cookies or consent.
 * @param {any[]} tree
 * @param {string} [clicked] the ref the agent just clicked: a banner holding it is the agent's own choice, left alone
 * @returns {{ ref: string, name: string } | undefined}
 */
function findReject(tree, clicked) {
  /** @param {any[]} nodes @returns {{ ref: string, name: string } | undefined} */
  const inContainers = nodes => {
    for (const n of nodes ?? []) {
      if (typeof n !== 'object' || n.ariaHidden)
        continue;
      const found = containers.has(n.role) ? inBanner(n, clicked) : inContainers(n.children);
      if (found)
        return found;
    }
  };
  // The page usually sits in one top-level wrapper; its last child is the "last block" then.
  const top = tree?.length === 1 && tree[0]?.children ? tree[0].children : tree ?? [];
  const last = top.at(-1);
  // A banner appended to the body, not a wrapper of the page's own content.
  return inContainers(tree) ?? (top.length > 1 && !holdsMain(last) ? inBanner(last, clicked) : undefined);
}

module.exports = { findReject, rejectNames };
