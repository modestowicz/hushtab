// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { exifDate } = require('../lib/exif');
const { withExifDate } = require('./fixtures/exif-jpeg');

// SOI, a JFIF APP0, then EOI: enough for the marker walk.
const jpeg = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');

test('exifDate reads DateTimeOriginal in both byte orders', () => {
  assert.strictEqual(exifDate(withExifDate(jpeg, '2024:06:12 10:20:30')), '2024-06-12');
  assert.strictEqual(exifDate(withExifDate(jpeg, '2019:01:31 00:00:00', true)), '2019-01-31');
  const dated = withExifDate(jpeg, '2024:06:12 10:20:30');
  assert.strictEqual(exifDate(Buffer.concat([dated.subarray(0, 2), Buffer.from([0xff, 0xff]), dated.subarray(2)])), '2024-06-12', '0xFF fill bytes before APP1');
});

test('exifDate gives undefined without a date, never throws', () => {
  const dated = withExifDate(jpeg, '2024:06:12 10:20:30');
  assert.strictEqual(exifDate(jpeg), undefined, 'no EXIF');
  assert.strictEqual(exifDate(withExifDate(jpeg, '0000:00:00 00:00:00')), undefined, 'a zero date');
  assert.strictEqual(exifDate(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')), undefined, 'a PNG');
  assert.strictEqual(exifDate(Buffer.alloc(0)), undefined);
  // The APP1 segment ends at 2 + 4 + 6 + 64.
  for (let n = 0; n < dated.length; n++)
    assert.strictEqual(exifDate(dated.subarray(0, n)), n >= 76 ? '2024-06-12' : undefined, `truncated at ${n}`);
  // Garbage after a valid start: random bytes in every position.
  for (let i = 0; i < 500; i++) {
    const bad = Buffer.from(dated);
    for (let j = 0; j < 8; j++)
      bad[2 + Math.floor(Math.random() * (bad.length - 2))] = Math.floor(Math.random() * 256);
    exifDate(bad);
  }
});
