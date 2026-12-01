// Tiny Robot Coffee Buddy — make.fun art-jam entry.
//
// Draws one square PNG (1024x1024, <= 1 MiB) of the cutest tiny robot
// buddy holding a cup of coffee, as a cozy indie-game icon.
//
// Pure Node.js standard library: a hand-written PNG encoder over a raw
// RGBA pixel buffer (node:zlib for the DEFLATE stream). No network, no
// downloaded assets, no external images. Fully deterministic: the same
// run always writes byte-identical output.
//
// The picture is rendered at 2x and downsampled, so edges stay smooth.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------

const OUT_W = 1024;
const OUT_H = 1024;
const SS = 2; // supersampling factor for smooth edges
const W = OUT_W * SS;
const H = OUT_H * SS;

// Raw RGBA pixel buffer at render resolution.
const buf = new Uint8Array(W * H * 4);

type RGBA = [number, number, number, number];

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

// Alpha-blend a single device pixel.
function setPx(
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number,
): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  const sa = a / 255;
  const da = 1 - sa;
  buf[i] = clamp255(Math.round(r * sa + buf[i] * da));
  buf[i + 1] = clamp255(Math.round(g * sa + buf[i + 1] * da));
  buf[i + 2] = clamp255(Math.round(b * sa + buf[i + 2] * da));
  buf[i + 3] = 255;
}

// ---------------------------------------------------------------------------
// PNG encoding (hand-written: signature, IHDR, IDAT, IEND)
// ---------------------------------------------------------------------------

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(w: number, h: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type 6 = RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = 1 + w * 4;
  const raw = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(
      raw,
      y * stride + 1,
    );
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Drawing primitives (design space: 1024x1024, scaled by SS internally)
// ---------------------------------------------------------------------------

// Design coordinate -> device pixel.
function X(v: number): number {
  return Math.round(v * SS);
}

function circleD(
  cx: number,
  cy: number,
  r: number,
  color: RGBA,
  alpha: number = 255,
): void {
  const R = Math.round(r);
  const CX = Math.round(cx);
  const CY = Math.round(cy);
  for (let y = CY - R; y <= CY + R; y++) {
    const dy = y - CY;
    const dx = Math.floor(Math.sqrt(Math.max(0, R * R - dy * dy)));
    for (let x = CX - dx; x <= CX + dx; x++) {
      setPx(x, y, color[0], color[1], color[2], alpha);
    }
  }
}

function circle(
  cx: number,
  cy: number,
  r: number,
  color: RGBA,
  alpha: number = 255,
): void {
  circleD(X(cx), X(cy), X(r), color, alpha);
}

function ellipseD(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: RGBA,
  alpha: number = 255,
): void {
  const RX = Math.round(rx);
  const RY = Math.round(ry);
  const CX = Math.round(cx);
  const CY = Math.round(cy);
  for (let y = CY - RY; y <= CY + RY; y++) {
    const dy = (y - CY) / RY;
    const dx = Math.floor(RX * Math.sqrt(Math.max(0, 1 - dy * dy)));
    for (let x = CX - dx; x <= CX + dx; x++) {
      setPx(x, y, color[0], color[1], color[2], alpha);
    }
  }
}

function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: RGBA,
  alpha: number = 255,
): void {
  ellipseD(X(cx), X(cy), X(rx), X(ry), color, alpha);
}

function rectD(
  x: number,
  y: number,
  w: number,
  h: number,
  color: RGBA,
  alpha: number = 255,
): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = Math.round(x + w);
  const y1 = Math.round(y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      setPx(xx, yy, color[0], color[1], color[2], alpha);
    }
  }
}

function roundRectD(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: RGBA,
  alpha: number = 255,
): void {
  rectD(x + r, y, w - 2 * r, h, color, alpha);
  rectD(x, y + r, w, h - 2 * r, color, alpha);
  circleD(x + r, y + r, r, color, alpha);
  circleD(x + w - r, y + r, r, color, alpha);
  circleD(x + r, y + h - r, r, color, alpha);
  circleD(x + w - r, y + h - r, r, color, alpha);
}

function roundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: RGBA,
  alpha: number = 255,
): void {
  roundRectD(X(x), X(y), X(w), X(h), X(r), color, alpha);
}

// Rounded rectangle with a solid outline: outer shape in outline color,
// inner shape inset by the stroke width.
function strokeRoundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  sw: number,
  outline: RGBA,
  fill: RGBA,
): void {
  roundRect(x, y, w, h, r, outline);
  roundRect(
    x + sw,
    y + sw,
    w - 2 * sw,
    h - 2 * sw,
    Math.max(2, r - sw),
    fill,
  );
}

// Thick line with round caps, built from stamped circles.
function thickLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  color: RGBA,
  alpha: number = 255,
): void {
  const X1 = X(x1);
  const Y1 = X(y1);
  const X2 = X(x2);
  const Y2 = X(y2);
  const dx = X2 - X1;
  const dy = Y2 - Y1;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(len / Math.max(1, X(w) / 4)));
  const r = X(w) / 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    circleD(X1 + dx * t, Y1 + dy * t, r, color, alpha);
  }
}

// Arc (angles in radians; screen coords, so 90 degrees points down).
function arc(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  w: number,
  color: RGBA,
  alpha: number = 255,
): void {
  const n = Math.max(8, Math.ceil((Math.abs(a1 - a0) * X(r)) / 6));
  let px = cx + r * Math.cos(a0);
  let py = cy + r * Math.sin(a0);
  for (let i = 1; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const qx = cx + r * Math.cos(a);
    const qy = cy + r * Math.sin(a);
    thickLine(px, py, qx, qy, w, color, alpha);
    px = qx;
    py = qy;
  }
}

// Scanline polygon fill (device coords, even-odd rule).
function polygonD(
  pts: Array<[number, number]>,
  color: RGBA,
  alpha: number = 255,
): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) {
        setPx(x, y, color[0], color[1], color[2], alpha);
      }
    }
  }
}

function polygon(
  pts: Array<[number, number]>,
  color: RGBA,
  alpha: number = 255,
): void {
  polygonD(
    pts.map(([x, y]): [number, number] => [X(x), X(y)]),
    color,
    alpha,
  );
}

function heart(
  cx: number,
  cy: number,
  s: number,
  color: RGBA,
  alpha: number = 255,
): void {
  circle(cx - 0.32 * s, cy - 0.16 * s, 0.36 * s, color, alpha);
  circle(cx + 0.32 * s, cy - 0.16 * s, 0.36 * s, color, alpha);
  polygon(
    [
      [cx - 0.64 * s, cy - 0.02 * s],
      [cx + 0.64 * s, cy - 0.02 * s],
      [cx, cy + 0.66 * s],
    ],
    color,
    alpha,
  );
}

function sparkle(
  cx: number,
  cy: number,
  r: number,
  color: RGBA,
  alpha: number = 255,
): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 8; i++) {
    const ang = Math.PI / 2 + (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.3;
    pts.push([cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)]);
  }
  polygon(pts, color, alpha);
}

function fillVerticalGradient(top: RGBA, bottom: RGBA): void {
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = Math.round(top[0] + (bottom[0] - top[0]) * t);
    const g = Math.round(top[1] + (bottom[1] - top[1]) * t);
    const b = Math.round(top[2] + (bottom[2] - top[2]) * t);
    const base = y * W * 4;
    for (let x = 0; x < W; x++) {
      const i = base + x * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = 255;
    }
  }
}

function radialGlow(
  cx: number,
  cy: number,
  radius: number,
  color: RGBA,
  maxAlpha: number,
): void {
  const CX = X(cx);
  const CY = X(cy);
  const R = X(radius);
  for (let y = CY - R; y <= CY + R; y++) {
    for (let x = CX - R; x <= CX + R; x++) {
      const dx = x - CX;
      const dy = y - CY;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= R) continue;
      const f = 1 - d / R;
      const a = Math.round(maxAlpha * f * f);
      setPx(x, y, color[0], color[1], color[2], a);
    }
  }
}

// ---------------------------------------------------------------------------
// Palette — warm, cozy, indie-game icon colors
// ---------------------------------------------------------------------------

const INK: RGBA = [74, 50, 38]; // warm dark brown outline
const CREAM: RGBA = [255, 253, 247]; // robot head
const TEAL: RGBA = [121, 205, 187]; // robot body
const TEAL_DARK: RGBA = [78, 138, 124]; // feet, rivets
const CORAL: RGBA = [255, 122, 89]; // accents, heart, antenna ball
const MUG: RGBA = [255, 138, 92]; // coffee mug
const COFFEE: RGBA = [92, 58, 33]; // coffee surface
const COFFEE_LIGHT: RGBA = [123, 75, 42];
const BLUSH: RGBA = [255, 158, 158]; // cheeks
const EYE: RGBA = [51, 38, 31]; // eyes, smile
const WHITE: RGBA = [255, 255, 255];
const GOLD: RGBA = [255, 196, 107]; // halo, sparkles
const PEACH: RGBA = [255, 180, 162]; // ears, bokeh

// ---------------------------------------------------------------------------
// Background
// ---------------------------------------------------------------------------

function drawBackground(): void {
  // Warm cream gradient, peach at the top fading to pale cream.
  fillVerticalGradient([255, 227, 179], [255, 247, 230]);

  // Soft bokeh dots for a cozy depth.
  circle(178, 218, 26, PEACH, 70);
  circle(852, 196, 20, GOLD, 70);
  circle(138, 706, 18, GOLD, 60);
  circle(884, 648, 24, PEACH, 60);
  circle(238, 884, 16, PEACH, 55);
  circle(806, 886, 20, GOLD, 55);

  // Warm halo glow behind the robot so it pops as the subject.
  radialGlow(512, 470, 350, GOLD, 80);

  // Soft ground shadow under the robot's feet.
  ellipse(512, 856, 292, 40, [217, 160, 102], 90);
  ellipse(512, 856, 200, 26, [217, 160, 102], 80);
}

// ---------------------------------------------------------------------------
// Robot head — antenna, ears, big expressive eyes, blush, smile
// ---------------------------------------------------------------------------

function drawHead(): void {
  // Antenna (drawn first so the head covers the stem base).
  thickLine(512, 300, 512, 232, 12, [122, 139, 153]);
  circle(512, 214, 24, CORAL);
  circle(504, 206, 8, WHITE, 230);

  // Side ears with dark centers.
  circle(344, 418, 24, INK);
  circle(344, 418, 18, PEACH);
  circle(344, 418, 7, INK);
  circle(680, 418, 24, INK);
  circle(680, 418, 18, PEACH);
  circle(680, 418, 7, INK);

  // Head: big rounded square, cream with a warm outline.
  strokeRoundRect(352, 296, 320, 244, 72, 10, INK, CREAM);

  // Soft highlight on the top-left of the head.
  ellipse(428, 344, 62, 24, WHITE, 70);

  // Big round eyes with bright highlights — the expressive center.
  ellipse(448, 424, 30, 40, EYE);
  ellipse(576, 424, 30, 40, EYE);
  circle(438, 408, 11, WHITE, 240);
  circle(566, 408, 11, WHITE, 240);
  circle(458, 438, 5, WHITE, 200);
  circle(586, 438, 5, WHITE, 200);

  // Happy raised eyebrows.
  arc(448, 420, 46, Math.PI * 1.18, Math.PI * 1.82, 8, INK);
  arc(576, 420, 46, Math.PI * 1.18, Math.PI * 1.82, 8, INK);

  // Rosy cheeks.
  circle(404, 492, 24, BLUSH, 150);
  circle(620, 492, 24, BLUSH, 150);

  // Small warm smile.
  arc(512, 478, 26, Math.PI * 0.12, Math.PI * 0.88, 8, EYE);
}

// ---------------------------------------------------------------------------
// Robot body — teal torso, belly panel with a heart, little feet
// ---------------------------------------------------------------------------

function drawBody(): void {
  // Torso, overlapping the head slightly so the robot reads as one piece.
  strokeRoundRect(372, 528, 280, 264, 56, 10, INK, TEAL);

  // Rivets at the top corners of the torso.
  circle(396, 556, 7, TEAL_DARK);
  circle(628, 556, 7, TEAL_DARK);

  // Belly panel — mostly tucked behind the mug, its top edge peeking out.
  strokeRoundRect(426, 616, 172, 108, 28, 6, INK, [255, 246, 227]);

  // Little feet peeking out under the torso.
  strokeRoundRect(396, 776, 92, 56, 22, 8, INK, TEAL_DARK);
  strokeRoundRect(536, 776, 92, 56, 22, 8, INK, TEAL_DARK);
}

// ---------------------------------------------------------------------------
// Arms, mug, coffee, steam
// ---------------------------------------------------------------------------

// One wavy steam curl rising from the coffee.
function steam(
  cx: number,
  topY: number,
  bottomY: number,
  amp: number,
  color: RGBA,
  alpha: number,
): void {
  let px = cx;
  let py = bottomY;
  for (let y = bottomY - 8; y >= topY; y -= 8) {
    const x = cx + amp * Math.sin((bottomY - y) / 26);
    thickLine(px, py, x, y, 9, color, alpha);
    px = x;
    py = y;
  }
}

function drawMugAndArms(): void {
  // Arms reaching forward from the torso to the mug.
  thickLine(392, 622, 452, 706, 46, INK);
  thickLine(392, 622, 452, 706, 36, TEAL);
  thickLine(632, 622, 572, 706, 46, INK);
  thickLine(632, 622, 572, 706, 36, TEAL);

  // Mug handle (drawn before the mug body so the joints hide behind it).
  arc(570, 724, 26, -Math.PI * 0.44, Math.PI * 0.44, 20, INK);
  arc(570, 724, 26, -Math.PI * 0.44, Math.PI * 0.44, 12, MUG);

  // The mug itself, held front and center.
  strokeRoundRect(452, 664, 120, 128, 22, 8, INK, MUG);

  // Coffee surface peeking over the rim.
  ellipse(512, 678, 50, 14, COFFEE);
  ellipse(512, 676, 36, 9, COFFEE_LIGHT, 200);

  // A tiny happy face on the mug — the buddy's buddy.
  circle(492, 738, 6, EYE);
  circle(532, 738, 6, EYE);
  arc(512, 738, 14, Math.PI * 0.12, Math.PI * 0.88, 6, EYE);

  // Little mitten hands gripping the mug's sides.
  circle(448, 716, 28, INK);
  circle(448, 716, 22, CREAM);
  circle(576, 716, 28, INK);
  circle(576, 716, 22, CREAM);

  // Two curls of steam rising toward the robot's chin.
  steam(488, 556, 652, 10, WHITE, 190);
  steam(536, 548, 648, 10, WHITE, 190);

  // A little heart floating above the coffee, like latte art.
  heart(512, 644, 20, CORAL);
}

// ---------------------------------------------------------------------------
// Floating decorations — hearts and sparkles around the robot
// ---------------------------------------------------------------------------

function drawDecorations(): void {
  heart(706, 330, 20, CORAL, 230);
  heart(318, 356, 16, BLUSH, 230);
  sparkle(700, 520, 16, GOLD);
  sparkle(330, 560, 14, GOLD);
  sparkle(660, 250, 12, GOLD);
}

// ---------------------------------------------------------------------------
// Downsample the 2x render buffer to the final 1024x1024 image,
// with a gentle warm vignette at the corners.
// ---------------------------------------------------------------------------

function downsample(): Uint8Array {
  const out = new Uint8Array(OUT_W * OUT_H * 4);
  for (let oy = 0; oy < OUT_H; oy++) {
    for (let ox = 0; ox < OUT_W; ox++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((oy * SS + sy) * W + ox * SS + sx) * 4;
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
        }
      }
      const n = SS * SS;
      let R = Math.round(r / n);
      let G = Math.round(g / n);
      let B = Math.round(b / n);

      const dx = (ox + 0.5) / OUT_W - 0.5;
      const dy = (oy + 0.5) / OUT_H - 0.5;
      const d = Math.sqrt(dx * dx + dy * dy) / 0.7071;
      if (d > 0.72) {
        const t = Math.min(1, (d - 0.72) / 0.28) * 0.1;
        R = Math.round(R + (217 - R) * t);
        G = Math.round(G + (142 - G) * t);
        B = Math.round(B + (74 - B) * t);
      }

      const o = (oy * OUT_W + ox) * 4;
      out[o] = R;
      out[o + 1] = G;
      out[o + 2] = B;
      out[o + 3] = 255;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Scene and entry point
// ---------------------------------------------------------------------------

function drawScene(): void {
  drawBackground();
  drawBody();
  drawHead();
  drawMugAndArms();
  drawDecorations();
}

function main(): void {
  drawScene();
  const rgba = downsample();
  const png = encodePNG(OUT_W, OUT_H, rgba);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${OUT_W}x${OUT_H}, ${png.length} bytes)`);
}

main();
