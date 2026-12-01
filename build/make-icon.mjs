// build/icon.svg 와 같은 모양(어두운 사각형 + 밝은 A)을 직접 그려 build/icon.ico(16~256, PNG 내장)를 만듦. 의존성 없음
// 실행: npm run icon  (icon.svg를 바꾸면 아래 숫자도 같이 바꿀 것)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BG = [0x1e, 0x1e, 0x1e], FG = [0xdc, 0xdd, 0xde];
const RECT = { x: 8, y: 8, w: 240, h: 240, r: 16 }, STROKE = 24;
const LINES = [[128, 54, 72, 200], [128, 54, 184, 200], [94, 148, 162, 148]];

const inRect = (x, y) => { const { x: rx, y: ry, w, h, r } = RECT; const cx = Math.min(Math.max(x, rx + r), rx + w - r), cy = Math.min(Math.max(y, ry + r), ry + h - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= rx && x <= rx + w && y >= ry && y <= ry + h; };
const segDist = (x, y, [x1, y1, x2, y2]) => { const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - x1 - t * dx, y - y1 - t * dy); };
const inGlyph = (x, y) => LINES.some((l) => segDist(x, y, l) <= STROKE / 2);

function render(S) {
  const N = 4, k = 256 / S, px = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let bg = 0, fg = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (x + (i + 0.5) / N) * k, v = (y + (j + 0.5) / N) * k; if (inRect(u, v)) { if (inGlyph(u, v)) fg++; else bg++; } }
    const a = (bg + fg) / (N * N), f = bg + fg ? fg / (bg + fg) : 0;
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
