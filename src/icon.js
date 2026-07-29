// Generates the tray icon at runtime so the repo needs no binary assets.
// Builds a real PNG (signature + IHDR + IDAT + IEND) from a pixel-art grid.
const zlib = require('zlib');

// 16x16 lemon. '.' = transparent, o = outline, y = body, d = shade, l = light, g = leaf
const ART = [
  '................',
  '.........gg.....',
  '....ooooogo.....',
  '...ollyyyyoo....',
  '..ollyyyyyydo...',
  '.oylyyyyyyyydo..',
  '.oyyyyyyyyyyydo.',
  'oyyyoyyyyoyyyydo',
  'oyyyoyyyyoyyyydo',
  'oyyyyyyyyyyyyydo',
  'oyyyyoyyyyoyyydo',
  '.oyyyyooooyyydo.',
  '.odyyyyyyyyydo..',
  '..oddyyyyyddo...',
  '...oodddddoo....',
  '.....oooooo.....',
];

const PALETTE = {
  '.': [0, 0, 0, 0],
  o: [92, 62, 12, 255],
  y: [255, 214, 59, 255],
  d: [226, 168, 30, 255],
  l: [255, 244, 168, 255],
  g: [106, 168, 58, 255],
};

function crc32(buf) {
  let c;
  const table = crc32.table || (crc32.table = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })());
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/** Renders ART at `scale` and returns PNG bytes. */
function renderPng(scale = 2) {
  const w = ART[0].length * scale;
  const h = ART.length * scale;
  // Raw scanlines: 1 filter byte (0 = none) + RGBA per pixel.
  const raw = Buffer.alloc(h * (1 + w * 4));
  let p = 0;
  for (let y = 0; y < h; y++) {
    raw[p++] = 0;
    const row = ART[Math.floor(y / scale)];
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = PALETTE[row[Math.floor(x / scale)]] || PALETTE['.'];
      raw[p++] = r; raw[p++] = g; raw[p++] = b; raw[p++] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // color type: RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

module.exports = { renderPng };
