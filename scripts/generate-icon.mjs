import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

// Generates a crisp 256x256 PNG-backed Windows .ico file (taped yellow sticky note with curled corner)
const W = 256;
const H = 256;

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function buildPng256() {
  // Raw scanlines: 1 filter byte (0) + W * 4 RGBA bytes per row
  const raw = Buffer.alloc(H * (1 + W * 4));

  for (let y = 0; y < H; y++) {
    const rowStart = y * (1 + W * 4);
    raw[rowStart] = 0; // filter None

    for (let x = 0; x < W; x++) {
      const p = rowStart + 1 + x * 4;

      // Coordinates for paper square (28..228, 34..232) with curled bottom-right corner
      const inPaperBox = x >= 28 && x <= 228 && y >= 34 && y <= 232;
      const curlCut = x + y > 416; // bottom-right fold diagonal
      const inPaper = inPaperBox && !curlCut;
      const inFoldTriangle =
        x >= 184 && y >= 188 && x <= 228 && y <= 232 && x + y <= 416;

      // Slightly rotated (-2.5 deg) top masking tape centered at (128, 34)
      const dx = x - 128;
      const dy = y - 34;
      const rx = dx * 0.999 - dy * 0.043;
      const ry = dx * 0.043 + dy * 0.999;
      const serration = Math.sin(ry * 0.85) * 2.8;
      const inTape = Math.abs(rx) <= 46 + serration && Math.abs(ry) <= 15;

      // Soft drop shadow beneath paper
      const inShadow =
        x >= 34 && x <= 234 && y >= 42 && y <= 240 && x + y <= 426;

      let r = 0,
        g = 0,
        b = 0,
        a = 0;

      if (inShadow && !inPaper) {
        r = 35;
        g = 24;
        b = 10;
        a = 58;
      }

      if (inPaper) {
        // Warm Canary Post-it vertical gradient
        const t = (y - 34) / 198;
        r = 255;
        g = Math.round(245 - t * 14);
        b = Math.round(138 - t * 34);
        a = 255;

        // Subtle ruled ink lines & handwritten scribble bars
        const isRule = y >= 90 && y <= 198 && (y - 90) % 34 <= 2 && x >= 52 && x <= 204;
        const isTextBar1 = y >= 76 && y <= 84 && x >= 54 && x <= 152;
        const isTextBar2 = y >= 112 && y <= 118 && x >= 54 && x <= 190;
        const isTextBar3 = y >= 146 && y <= 152 && x >= 54 && x <= 172;
        if (isTextBar1) {
          r = 48;
          g = 38;
          b = 16;
        } else if (isTextBar2 || isTextBar3) {
          r = 88;
          g = 72;
          b = 30;
        } else if (isRule) {
          r = 224;
          g = 196;
          b = 76;
        }
      }

      if (inFoldTriangle) {
        r = 234;
        g = 205;
        b = 62;
        a = 255;
      }

      if (inTape) {
        // Translucent cream masking tape blended over paper/background
        const tr = 248,
          tg = 238,
          tb = 204;
        if (a > 0) {
          r = Math.round(tr * 0.84 + r * 0.16);
          g = Math.round(tg * 0.84 + g * 0.16);
          b = Math.round(tb * 0.84 + b * 0.16);
          a = 255;
        } else {
          r = tr;
          g = tg;
          b = tb;
          a = 235;
        }
      }

      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idatData = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idatData),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const pngBuf = buildPng256();

// Wrap 256x256 PNG into standard Windows ICO container
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // type 1 = ICO
icoHeader.writeUInt16LE(1, 4); // 1 image entry

const dirEntry = Buffer.alloc(16);
dirEntry[0] = 0; // 0 means 256px width
dirEntry[1] = 0; // 0 means 256px height
dirEntry[2] = 0; // palette count
dirEntry[3] = 0; // reserved
dirEntry.writeUInt16LE(1, 4); // color planes
dirEntry.writeUInt16LE(32, 6); // 32 bpp
dirEntry.writeUInt32LE(pngBuf.length, 8); // PNG byte size
dirEntry.writeUInt32LE(6 + 16, 12); // offset = 22

const icoBuf = Buffer.concat([icoHeader, dirEntry, pngBuf]);

const outDir = path.join(process.cwd(), 'build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuf);
fs.writeFileSync(path.join(outDir, 'icon.png'), pngBuf);
console.log('Generated build/icon.ico and build/icon.png');
