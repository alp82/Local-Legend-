// Minimal PNG read/write and pixel helpers for the asset scripts. Built-in modules only.
// Reads 8-bit RGB and RGBA PNGs (non-interlaced), which is what the art exports use.
import { deflateSync, inflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Decodes a PNG into { width, height, data } with RGBA bytes. */
export function readPng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let i = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat = [];
  while (i < buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('ascii', i + 4, i + 8);
    const data = buf.subarray(i + 8, i + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      colorType = data[9];
      if (depth !== 8 || (colorType !== 2 && colorType !== 6) || data[12] !== 0) {
        throw new Error(`unsupported PNG (depth ${depth}, color type ${colorType}, interlace ${data[12]})`);
      }
    } else if (type === 'IDAT') idat.push(data);
    i += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
    for (let px = 0; px < width; px++) {
      const o = (y * width + px) * 4;
      out[o] = cur[px * bpp];
      out[o + 1] = cur[px * bpp + 1];
      out[o + 2] = cur[px * bpp + 2];
      out[o + 3] = bpp === 4 ? cur[px * bpp + 3] : 255;
    }
    cur.copy(prev);
  }
  return { width, height, data: out };
}

/** Encodes RGBA pixels as a PNG. */
export function writePng({ width, height, data }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function crop(img, x0, y0, w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(data, y * w * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4);
  return { width: w, height: h, data };
}

/**
 * Makes the white background transparent: flood-fills near-white pixels connected to the
 * image border, then turns white into alpha ("color to alpha") on those pixels and a thin
 * band around them, so anti-aliased edges keep no white halo. With `from` (points [x, y]), it
 * fills from those instead of the border: the background seen through gaps in the painting. A
 * light grey background is cut the same way, with its level as `white`.
 */
export function cutWhite(img, { white = 255, threshold = white - 30, band = 2, from = null } = {}) {
  const { width: w, height: h, data } = img;
  const bg = new Uint8Array(w * h);
  const light = (p) => Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) >= threshold;
  const stack = [];
  if (from) {
    for (const [x, y] of from) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) stack.push((y + j) * w + x + i);
  } else {
    for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  }
  while (stack.length) {
    const p = stack.pop();
    if (bg[p] || !light(p)) continue;
    bg[p] = 1;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - w);
    if (y < h - 1) stack.push(p + w);
  }
  // Grow the region by `band` pixels to reach the anti-aliased edge.
  let edge = bg;
  for (let k = 0; k < band; k++) {
    const next = edge.slice();
    for (let p = 0; p < w * h; p++) {
      if (edge[p]) continue;
      const x = p % w;
      if ((x > 0 && edge[p - 1]) || (x < w - 1 && edge[p + 1]) || (p >= w && edge[p - w]) || (p < w * (h - 1) && edge[p + w])) next[p] = 2;
    }
    edge = next;
  }
  const out = Buffer.from(data);
  for (let p = 0; p < w * h; p++) {
    if (!edge[p]) continue;
    const o = p * 4;
    const a = Math.max(0, white - data[o], white - data[o + 1], white - data[o + 2]) / white;
    // Fully cut the flooded background; soften only the edge band.
    const alpha = bg[p] ? Math.min(a * 255 * 1.6, 255) * (a > 0.12 ? 1 : 0) : Math.min(255, a * 255 * 3);
    if (alpha <= 0) {
      out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
      continue;
    }
    const af = alpha / 255;
    for (let c = 0; c < 3; c++) out[o + c] = Math.max(0, Math.min(255, Math.round(white - (white - data[o + c]) / af)));
    out[o + 3] = Math.round(Math.min(alpha, data[o + 3]));
  }
  return { width: w, height: h, data: out };
}

/**
 * Cuts a dark navy background (the mockup's tab bar) away from light or warm icons: flood-fills
 * from the border over bluish, darker pixels, then fades alpha in over a thin band by how warm
 * or bright each edge pixel is.
 */
export function cutNavy(img, { band = 2 } = {}) {
  const { width: w, height: h, data } = img;
  const lum = (o) => 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
  // 0 = background, 1 = icon.
  const iconness = (p) => {
    const o = p * 4;
    const warm = (data[o] - data[o + 2] - 4) / 40;
    const bright = (lum(o) - 135) / 50;
    return Math.max(0, Math.min(1, Math.max(warm, bright)));
  };
  const bg = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const p = stack.pop();
    if (bg[p] || iconness(p) >= 0.5) continue;
    bg[p] = 1;
    const x = p % w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  let edge = bg;
  for (let k = 0; k < band; k++) {
    const next = edge.slice();
    for (let p = 0; p < w * h; p++) {
      if (edge[p]) continue;
      const x = p % w;
      if ((x > 0 && edge[p - 1]) || (x < w - 1 && edge[p + 1]) || (p >= w && edge[p - w]) || (p < w * (h - 1) && edge[p + w])) next[p] = 2;
    }
    edge = next;
  }
  const out = Buffer.from(data);
  for (let p = 0; p < w * h; p++) {
    if (!edge[p]) continue;
    out[p * 4 + 3] = bg[p] ? 0 : Math.round(255 * iconness(p));
  }
  return { width: w, height: h, data: out };
}

/** Crops to the smallest box holding every pixel with alpha above `min`, plus `pad`. */
export function trim(img, { min = 8, pad = 2 } = {}) {
  const { width: w, height: h, data } = img;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > min) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return img;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  return crop(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}

/** Pads to a square, centered, with transparent pixels. */
export function square(img) {
  const s = Math.max(img.width, img.height);
  const data = Buffer.alloc(s * s * 4);
  const ox = (s - img.width) >> 1;
  const oy = (s - img.height) >> 1;
  for (let y = 0; y < img.height; y++) img.data.copy(data, ((oy + y) * s + ox) * 4, y * img.width * 4, (y + 1) * img.width * 4);
  return { width: s, height: s, data };
}

/** Downscales with an area (box) filter in premultiplied alpha, which keeps edges clean. */
export function resize(img, width, height) {
  const { width: sw, height: sh, data } = img;
  const out = Buffer.alloc(width * height * 4);
  const fx = sw / width;
  const fy = sh / height;
  for (let y = 0; y < height; y++) {
    const sy0 = y * fy;
    const sy1 = sy0 + fy;
    for (let x = 0; x < width; x++) {
      const sx0 = x * fx;
      const sx1 = sx0 + fx;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let wsum = 0;
      for (let yy = Math.floor(sy0); yy < Math.ceil(sy1); yy++) {
        const wy = Math.min(sy1, yy + 1) - Math.max(sy0, yy);
        for (let xx = Math.floor(sx0); xx < Math.ceil(sx1); xx++) {
          const wgt = wy * (Math.min(sx1, xx + 1) - Math.max(sx0, xx));
          const o = (Math.min(yy, sh - 1) * sw + Math.min(xx, sw - 1)) * 4;
          const al = data[o + 3] / 255;
          r += data[o] * al * wgt;
          g += data[o + 1] * al * wgt;
          b += data[o + 2] * al * wgt;
          a += al * wgt;
          wsum += wgt;
        }
      }
      const o = (y * width + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round((a / wsum) * 255);
    }
  }
  return { width, height, data: out };
}

/** Fades the image out toward a centered ellipse's edge: fully opaque inside `inner` (0..1 of the radius). */
export function featherEllipse(img, inner = 0.6) {
  const { width: w, height: h } = img;
  const out = Buffer.from(img.data);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2);
      const dy = (y + 0.5 - h / 2) / (h / 2);
      const d = Math.hypot(dx, dy);
      const k = d <= inner ? 1 : Math.max(0, 1 - (d - inner) / (1 - inner));
      out[(y * w + x) * 4 + 3] = Math.round(out[(y * w + x) * 4 + 3] * k * k * (3 - 2 * k));
    }
  }
  return { width: w, height: h, data: out };
}

/** Makes everything outside a centered circle transparent, with a 1 px soft edge. */
export function circleMask(img) {
  const { width: w, height: h } = img;
  const out = Buffer.from(img.data);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const k = Math.max(0, Math.min(1, r - d));
      out[(y * w + x) * 4 + 3] = Math.round(out[(y * w + x) * 4 + 3] * k);
    }
  }
  return { width: w, height: h, data: out };
}

/** Enlarges with a Lanczos filter, which keeps a painting's edges crisp (resize only shrinks well). */
export function enlarge(img, width, height) {
  const lanczos = (x) => (x === 0 ? 1 : Math.abs(x) >= 3 ? 0 : (3 * Math.sin(Math.PI * x) * Math.sin((Math.PI * x) / 3)) / (Math.PI * x) ** 2);
  const pass = (src, sw, sh, dw) => {
    const out = new Float32Array(dw * sh * 4);
    for (let x = 0; x < dw; x++) {
      const at = ((x + 0.5) * sw) / dw - 0.5;
      const from = Math.floor(at) - 2;
      const w = [0, 1, 2, 3, 4, 5].map((i) => lanczos(at - from - i));
      const sum = w.reduce((a, b) => a + b, 0);
      for (let y = 0; y < sh; y++) {
        for (let c = 0; c < 4; c++) {
          let v = 0;
          for (let i = 0; i < 6; i++) v += w[i] * src[(y * sw + Math.max(0, Math.min(sw - 1, from + i))) * 4 + c];
          out[(y * dw + x) * 4 + c] = v / sum;
        }
      }
    }
    return out;
  };
  const turn = (src, w, h) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) out[(x * h + y) * 4 + c] = src[(y * w + x) * 4 + c];
    return out;
  };
  const wide = pass(img.data, img.width, img.height, width);
  const tall = turn(pass(turn(wide, width, img.height), img.height, width, height), height, width);
  return { width, height, data: Buffer.from(Uint8ClampedArray.from(tall)) };
}

/** Scales to cover `w` × `h` and crops the middle, like CSS background-size: cover. */
export function cover(img, w, h) {
  const k = Math.max(w / img.width, h / img.height);
  const sw = Math.round(img.width * k);
  const sh = Math.round(img.height * k);
  const scaled = resize(img, Math.max(w, sw), Math.max(h, sh));
  return crop(scaled, Math.floor((scaled.width - w) / 2), Math.floor((scaled.height - h) / 2), w, h);
}

/** Draws `top` over `base` (same size), alpha over. */
export function over(base, top) {
  const out = Buffer.from(base.data);
  for (let i = 0; i < out.length; i += 4) {
    const a = top.data[i + 3] / 255;
    if (a === 0) continue;
    const b = out[i + 3] / 255;
    const oa = a + b * (1 - a);
    for (let c = 0; c < 3; c++) out[i + c] = Math.round((top.data[i + c] * a + out[i + c] * b * (1 - a)) / oa);
    out[i + 3] = Math.round(oa * 255);
  }
  return { width: base.width, height: base.height, data: out };
}

/** Multiplies the color by `k` (0..1), keeping alpha: a darker, quieter backdrop. */
export function dim(img, k) {
  const out = Buffer.from(img.data);
  for (let i = 0; i < out.length; i += 4) for (let c = 0; c < 3; c++) out[i + c] = Math.round(out[i + c] * k);
  return { width: img.width, height: img.height, data: out };
}

/** Blends the bottom `share` of the image smoothly into `rgb`. */
export function fadeBottom(img, rgb, share) {
  const { width: w, height: h } = img;
  const out = Buffer.from(img.data);
  const start = Math.floor(h * (1 - share));
  for (let y = start; y < h; y++) {
    const t = (y - start) / Math.max(1, h - start);
    const k = t * t * (3 - 2 * t);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(out[o + c] * (1 - k) + rgb[c] * k);
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

/**
 * Paints color(x, y) → [r, g, b, a = 1] wherever inside(x, y) holds, antialiased with 4 × 4
 * samples per pixel, over what's there. Changes img in place.
 */
export function paint(img, inside, color) {
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      let hit = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) hit++;
      if (!hit) continue;
      const [r, g, b, a = 1] = color(x, y);
      const al = (a * hit) / 16;
      const i = (y * img.width + x) * 4;
      const ba = img.data[i + 3] / 255;
      const oa = al + ba * (1 - al);
      img.data[i] = Math.round((r * al + img.data[i] * ba * (1 - al)) / oa);
      img.data[i + 1] = Math.round((g * al + img.data[i + 1] * ba * (1 - al)) / oa);
      img.data[i + 2] = Math.round((b * al + img.data[i + 2] * ba * (1 - al)) / oa);
      img.data[i + 3] = Math.round(oa * 255);
    }
  }
}

/** inside(x, y) for a polygon given as [[x, y], …] (even-odd rule). */
export function inPolygon(pts) {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}

/** inside(x, y) for an ellipse. */
export function inEllipse(cx, cy, rx, ry) {
  return (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
}

/** A transparent image. */
export function blank(width, height) {
  return { width, height, data: Buffer.alloc(width * height * 4) };
}
