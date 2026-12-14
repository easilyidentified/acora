// 앱 아이콘 = 어두운 둥근 사각형 + 밝은 말 (주인 로고의 말 그림 desktop/brand/horse-white.png 투명도) → build/icon.ico(16~256, PNG 내장) · icon.png · icon-1024.png. 의존성 없음
// 실행: npm run icon  (말 그림을 바꾸면 다시 실행)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BG = [0x1e, 0x1e, 0x1e], FG = [0xdc, 0xdd, 0xde];
const RECT = { x: 8, y: 8, w: 240, h: 240, r: 16 }, GLYPH = { x: 30, y: 30, s: 196 }; // 256 기준 좌표

// PNG 읽기 (8비트 RGBA · 비월 없음만: 말 그림이 그 형식)
function readPng(file) {
  const b = fs.readFileSync(file); let p = 8, W = 0, H = 0; const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); if (d[8] !== 8 || d[9] !== 6 || d[12] !== 0) throw new Error(`${file}: 8비트 RGBA PNG만 읽음`); }
    if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), row = W * 4, px = Buffer.alloc(row * H);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (row + 1)], src = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)), o = y * row;
    for (let i = 0; i < row; i++) {
      const a = i >= 4 ? px[o + i - 4] : 0, up = y ? px[o - row + i] : 0, c = y && i >= 4 ? px[o - row + i - 4] : 0;
      const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
      px[o + i] = (src[i] + [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f]) & 255;
    }
  }
  return { W, H, px };
}
const horse = readPng(path.join(import.meta.dirname, '..', 'desktop', 'brand', 'horse-white.png'));
const alphaAt = (u, v) => { // 256 좌표 → 말 그림 투명도 0~1
  const x = Math.floor((u - GLYPH.x) / GLYPH.s * horse.W), y = Math.floor((v - GLYPH.y) / GLYPH.s * horse.H);
  return x < 0 || y < 0 || x >= horse.W || y >= horse.H ? 0 : horse.px[(y * horse.W + x) * 4 + 3] / 255;
};
const inRect = (x, y) => { const { x: rx, y: ry, w, h, r } = RECT; const cx = Math.min(Math.max(x, rx + r), rx + w - r), cy = Math.min(Math.max(y, ry + r), ry + h - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= rx && x <= rx + w && y >= ry && y <= ry + h; };

function render(S) {
  const N = Math.max(3, Math.ceil(768 / S)), k = 256 / S, px = Buffer.alloc(S * S * 4); // 작은 크기일수록 많이 뽑아 평균 (가는 선이 끊기지 않게)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let inside = 0, fg = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (x + (i + 0.5) / N) * k, v = (y + (j + 0.5) / N) * k; if (inRect(u, v)) { inside++; fg += alphaAt(u, v); } }
    const a = inside / (N * N), f = inside ? fg / inside : 0;
    px.set([...BG.map((c, n) => Math.round(c + (FG[n] - c) * f)), Math.round(a * 255)], (y * S + x) * 4);
  }
  return png(S, px);
}
function png(S, px) {
  const rows = Buffer.concat(Array.from({ length: S }, (_, y) => Buffer.concat([Buffer.from([0]), px.subarray(y * S * 4, (y + 1) * S * 4)])));
  const chunk = (type, d) => { const b = Buffer.alloc(4); b.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([b, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const sizes = [16, 24, 32, 48, 64, 128, 256], imgs = sizes.map(render);
const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = 6 + 16 * sizes.length;
const dir = Buffer.concat(sizes.map((s, n) => { const e = Buffer.alloc(16); e[0] = s & 255; e[1] = s & 255; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(imgs[n].length, 8); e.writeUInt32LE(off, 12); off += imgs[n].length; return e; }));
const out = path.join(import.meta.dirname, 'icon.ico');
fs.writeFileSync(out, Buffer.concat([head, dir, ...imgs]));
fs.writeFileSync(path.join(import.meta.dirname, 'icon.png'), imgs[sizes.indexOf(256)]); // 미리보기
fs.writeFileSync(path.join(import.meta.dirname, 'icon-1024.png'), render(1024)); // Mac(.icns는 electron-builder가 이 PNG로 만듦, 512px 이상 필요)
console.log('icon.ico', fs.statSync(out).size, 'bytes,', sizes.join('/'));
