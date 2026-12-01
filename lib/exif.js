// @ts-check
'use strict';

/**
 * `DateTimeOriginal` of a JPEG as `YYYY-MM-DD`, or undefined. Never throws: every offset is bounds-checked.
 * @param {Buffer} buf
 * @returns {string | undefined}
 */
function exifDate(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8)
    return;
  let pos = 2;
  while (pos + 4 <= buf.length && buf[pos] === 0xff) {
    // 0xFF fill bytes may pad before a marker.
    if (buf[pos + 1] === 0xff) {
      pos++;
      continue;
    }
    const marker = buf[pos + 1];
    // Start of scan or end of image: no more metadata segments.
    if (marker === 0xda || marker === 0xd9)
      return;
    const len = buf.readUInt16BE(pos + 2);
    const start = pos + 4, end = pos + 2 + len;
    if (len < 2 || end > buf.length)
      return;
    if (marker === 0xe1 && buf.toString('latin1', start, start + 6) === 'Exif\0\0')
      return tiffDate(buf.subarray(start + 6, end));
    pos = end;
  }
}

/** @param {Buffer} t the TIFF block */
function tiffDate(t) {
  if (t.length < 8)
    return;
  const order = t.toString('latin1', 0, 2);
  if (order !== 'II' && order !== 'MM')
    return;
  const le = order === 'II';
  const u16 = (/** @type {number} */ o) => o + 2 <= t.length ? (le ? t.readUInt16LE(o) : t.readUInt16BE(o)) : undefined;
  const u32 = (/** @type {number} */ o) => o + 4 <= t.length ? (le ? t.readUInt32LE(o) : t.readUInt32BE(o)) : undefined;
  if (u16(2) !== 42)
    return;
  /** Offset of the value of `tag` in the IFD at `ifd`: the entry's value field, as given. */
  const find = (/** @type {number | undefined} */ ifd, /** @type {number} */ tag) => {
    const count = ifd === undefined ? undefined : u16(ifd);
    for (let i = 0; ifd !== undefined && count !== undefined && i < count; i++) {
      const entry = ifd + 2 + i * 12;
      if (u16(entry) === tag)
        return u32(entry + 8);
    }
  };
  const date = find(find(u32(4), 0x8769), 0x9003);
  if (date === undefined || date + 10 > t.length)
    return;
  const m = t.toString('latin1', date, date + 10).match(/^(\d{4}):(\d{2}):(\d{2})$/);
  if (!m || m[1] === '0000' || m[2] === '00' || m[3] === '00')
    return;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

module.exports = { exifDate };
