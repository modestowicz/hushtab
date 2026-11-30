// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { imageResults, smallThumb } = require('../lib/images');

const tree = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'ecosia-images.json'), 'utf-8'));
const first = 'https://www.nps.gov/articles/images/red-fox_Ed-Sharron-copy.jpg?maxwidth=650&autorotate=false';

test('imageResults: title, size, domain, image, thumb and page per result', () => {
  const out = imageResults(tree, { [first]: 'https://tse4.mm.bing.net/th/id/OIP.7L9n85AYlcQqn-LXWreT9gHaHs?r=0&pid=Api' });
  assert.strictEqual(out.split('\n').slice(0, 4).join('\n'), `1. Red Fox (Vulpes vulpes) Minecraft Mob Skin (582×605, www.planetminecraft.com)
   image: ${first}
   thumb: https://tse4.mm.bing.net/th/id/OIP.7L9n85AYlcQqn-LXWreT9gHaHs?r=0&pid=Api&w=200&h=200
   page: https://www.planetminecraft.com/mob-skin/red-fox-vulpes-vulpes-6783290/`);
  assert.strictEqual(out.match(/^\d+\. /gm)?.length, 4);
  assert.strictEqual(out.match(/thumb:/g)?.length, 1, 'a missing thumb leaves out the line');
  assert.doesNotMatch(out, /undefined|Related|images\?q=/);
});

test('imageResults: at most 10, missing fields left out, none gives an empty string', () => {
  const article = (/** @type {number} */ i) => ({ role: 'article', name: `T${i}`, children: [
    { role: 'link', name: `T${i}`, url: `https://i.example/${i}.jpg` },
    { role: 'link', name: `T${i}`, url: `https://p.example/${i}` },
  ] });
  const out = imageResults([{ role: 'feed', children: Array.from({ length: 12 }, (_, i) => article(i)) }]);
  assert.strictEqual(out.match(/^\d+\. /gm)?.length, 10);
  assert.match(out, /^1\. T0\n {3}image: https:\/\/i\.example\/0\.jpg\n {3}page: https:\/\/p\.example\/0\n2\. /);
  assert.strictEqual(imageResults([{ role: 'article', name: 'one link', children: [{ role: 'link', name: 'x', url: 'https://x.example/' }] }]), '');
  assert.strictEqual(imageResults(undefined), '');
});

test('smallThumb: size only on Bing thumbnails', () => {
  assert.strictEqual(smallThumb('https://tse1.mm.bing.net/th/id/OIP.x?r=0&pid=Api&w=474'), 'https://tse1.mm.bing.net/th/id/OIP.x?r=0&pid=Api&w=200&h=200');
  assert.strictEqual(smallThumb('https://example.com/th/id/x?r=0'), 'https://example.com/th/id/x?r=0');
  assert.strictEqual(smallThumb('https://tse1.mm.bing.net/other?a=1'), 'https://tse1.mm.bing.net/other?a=1');
  assert.strictEqual(smallThumb('not a url'), 'not a url');
});
