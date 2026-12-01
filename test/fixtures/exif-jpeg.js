// @ts-check
'use strict';

/**
 * `jpeg` with an Exif APP1 segment holding `DateTimeOriginal`, inserted after SOI.
 * @param {Buffer} jpeg @param {string} date `YYYY:MM:DD HH:MM:SS` @param {boolean} [le] little-endian (`II`) TIFF
 */
function withExifDate(jpeg, date, le = false) {
  const t = Buffer.alloc(64);
  const u16 = (/** @type {number} */ v, /** @type {number} */ o) => le ? t.writeUInt16LE(v, o) : t.writeUInt16BE(v, o);
  const u32 = (/** @type {number} */ v, /** @type {number} */ o) => le ? t.writeUInt32LE(v, o) : t.writeUInt32BE(v, o);
  t.write(le ? 'II' : 'MM', 0, 'latin1');
  u16(42, 2);
  u32(8, 4);
  // IFD0: one entry, the Exif sub-IFD pointer (LONG) to 26.
  u16(1, 8);
  u16(0x8769, 10), u16(4, 12), u32(1, 14), u32(26, 18);
  // Exif sub-IFD: DateTimeOriginal (ASCII, 20 bytes) at 44.
  u16(1, 26);
  u16(0x9003, 28), u16(2, 30), u32(20, 32), u32(44, 36);
  t.write(`${date}\0`, 44, 'latin1');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

module.exports = { withExifDate };
