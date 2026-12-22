// Biçim: gürültü, arazi yüksekliği, peribacalarının uzaklık alanı (SDF) ve ağ üretimi.
// Eksenler: +x güney, -x kuzey, -z doğu (Erciyes), +z batı (seyir terası). Birim: metre.

function makeRng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const LATTICE = (() => {
  const r = makeRng(1907), a = new Float32Array(32768);
  for (let i = 0; i < a.length; i++) a[i] = r();
  return a;
})();

/** Değer gürültüsü, 0..1 */
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const x0 = xi & 31, x1 = (xi + 1) & 31;
  const y0 = (yi & 31) << 5, y1 = ((yi + 1) & 31) << 5;
  const z0 = (zi & 31) << 10, z1 = ((zi + 1) & 31) << 10;
  const L = LATTICE;
  const a = lerp(lerp(L[x0 | y0 | z0], L[x1 | y0 | z0], u), lerp(L[x0 | y1 | z0], L[x1 | y1 | z0], u), v);
  const b = lerp(lerp(L[x0 | y0 | z1], L[x1 | y0 | z1], u), lerp(L[x0 | y1 | z1], L[x1 | y1 | z1], u), v);
  return a + (b - a) * w;
}

function fbm2(x, z, octaves, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x, seed + i * 7.3, z);
    norm += amp; amp *= 0.5;
    const nx = x * 1.62 + z * 1.18; z = z * 1.62 - x * 1.18; x = nx;
  }
  return sum / norm;
}

/** Sırtlı gürültü: vadilerde keskin, sırtlarda yuvarlak, tüf yamaçları gibi */
const billow = (x, z, seed) => Math.abs(noise3(x, seed, z) * 2 - 1);

// ---------- Arazi ----------

const terraceEdge = z => (z < 20 ? lerp(0.6, -3.2, smooth(3, 20, z)) : -3.2 - (z - 20) * 0.12);

function terraceMask(x, z) {
  return smooth(-1.6, 1.4, x - terraceEdge(z)) * smooth(1.2, 5, z);
}

/** Bir noktanın yüksekliği; out verilirse [tüf, yol, bitki] maskelerini de yazar */
function ground(x, z, out) {
  const r = Math.hypot(x, z);
  const n = fbm2(x * 0.06, z * 0.06, 4, 3);

  // Sola ve arkaya doğru inen vadi
  let h = -2.6 * smooth(2.5, -7, x) - 15 * smooth(-5, -62, x) - 11 * smooth(-10, -95, z) * smooth(60, 0, x);
  h += (n - 0.5) * 4.5 * smooth(6, 30, r);

  // Sağ arkadaki krem renkli tüf sırtı
  const hill = smooth(6, 34, x + (z + 10) * 0.15) * smooth(7, -9, z) * smooth(190, 90, r);
  const foldX = x * 0.17 + z * 0.12 + n * 2.2;
  const folds = billow(foldX, z * 0.035 - x * 0.02, 21);
  h += hill * (9 + 4 * n - 0 + folds * 3.2);

  // Vadideki beyaz tüf dalgaları
  const bad = smooth(0.35, 0.75, 1.15 - Math.hypot((x + 30) / 46, (z + 62) / 34)) ;
  const w1 = billow(x * 0.13 + n * 1.5, z * 0.05, 33), w2 = billow(x * 0.3, z * 0.12 + n, 41);
  h += bad * (w1 * 7 + w2 * 1.8);
  const bad2 = smooth(0.3, 0.7, 1.1 - Math.hypot((x + 24) / 20, (z - 4) / 17));
  h += bad2 * (w1 * 3.4 + w2 * 1.2);

  // Uzaktaki yassı tepeler; Erciyes yönünde alçalır
  if (r > 260) {
    const f = smooth(330, 1700, r);
    const m = fbm2(x * 0.0011 + 5, z * 0.0011, 5, 60);
    const gully = billow(x * 0.006 + m * 3, z * 0.006, 71);
    const gap = 1 - 0.42 * Math.exp(-(((x + 250) / 620) ** 2)) * (z < 0 ? 1 : 0);
    let hills = 330 * Math.max(0, m - 0.25) * gap;
    if (hills > 105) hills = 105 + (hills - 105) * 0.22;
    h += f * (hills + gully * 20 * smooth(5, 40, hills) * smooth(125, 95, hills));
    h += smooth(260, 420, r) * (fbm2(x * 0.012, z * 0.012, 3, 90) - 0.5) * 9;
  }

  const t = terraceMask(x, z) * smooth(160, 90, r);
  h = lerp(h, 0.05 + (x - 4) * 0.035 + (n - 0.5) * 0.25, t);
  h += (noise3(x * 0.55, 5, z * 0.55) - 0.5) * 0.4 * (1 - t);

  if (out) {
    const patch = smooth(0.52, 0.66, fbm2(x * 0.09 + 9, z * 0.09, 3, 14));
    let tuff = Math.max(smooth(0.03, 0.22, hill) * smooth(0.12, 0.4, folds + 0.42 * smooth(8, 17, x) - 0.4 * patch), bad * smooth(0.1, 0.34, w1), bad2 * smooth(0.14, 0.4, w1) * 0.95);
    if (r > 300) tuff = Math.max(tuff, 0.7 * smooth(0.6, 0.72, fbm2(x * 0.007, z * 0.011, 4, 120)));
    tuff *= 1 - t;
    out[0] = tuff; out[1] = t;
    out[2] = (1 - tuff) * (1 - t) * (0.35 + 0.65 * smooth(0.35, 0.65, n));
  }
  return h;
}

// ---------- Peribacaları ----------

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** [y, değer] noktalarından yumuşak eğri */
function curve(points) {
  return y => {
    if (y <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      if (y < points[i][0]) {
        const [y0, v0] = points[i - 1], [y1, v1] = points[i];
        return lerp(v0, v1, (y - y0) / (y1 - y0));
      }
    }
    return points[points.length - 1][1];
  };
}

/** Yuvarlatılmış kaya bloğu: merkez, yarı boylar, (z, y, x) dönüşleri, köşelilik */
function boulder(c, s, rz, ry, rx, power, rough, seed) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX')).transpose().elements;
  const widest = 1 / Math.max(...s);
  return (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    const a = Math.abs(m[0] * x + m[4] * y + m[8] * z) / s[0];
    const b = Math.abs(m[1] * x + m[5] * y + m[9] * z) / s[1];
    const d = Math.abs(m[2] * x + m[6] * y + m[10] * z) / s[2];
    const q = (a ** power + b ** power + d ** power) ** (1 / power) || 1e-3, k = power - 1;
    const slope = Math.hypot((a / q) ** k / s[0], (b / q) ** k / s[1], (d / q) ** k / s[2]);
    const e = (q - 1) / Math.max(slope, widest);
    if (e > 0.9 || e < -0.9) return e;
    return e + rough * ((noise3(x * 1.1 + seed, y * 1.6, z * 1.1) - 0.5) * 0.62 + (noise3(x * 2.9, y * 4.2 + seed, z * 2.9) - 0.5) * 0.24);
  };
}

/** Koni gövde: yarıçap ve eksen eğrileri, dikey oluklar, çatlaklar */
function column(o) {
  const rad = curve(o.radius), ax = curve(o.axisX), az = curve(o.axisZ || [[0, 0]]);
  return (x, y, z) => {
    const px = (x - ax(y)) / o.oval[0], pz = (z - az(y)) / o.oval[1];
    const q = Math.hypot(px, pz);
    let d = Math.max((q - rad(y)) * 0.86, y - o.top);
    if (d > 1.3 || d < -1.3) return d;
    const s = o.seed;
    const facet = noise3(x * 0.42 + s, y * 0.2, z * 0.42) - 0.5;
    const flute = noise3(px / (q + 0.3) * 2.6 + s, y * 0.16 + 3, pz / (q + 0.3) * 2.6) - 0.5;
    const mid = noise3(x * 1.15, y * 0.8 + s, z * 1.15) - 0.5;
    const crack = Math.abs(noise3(x * 0.75 + s * 2, y * 0.45, z * 0.75) * 2 - 1);
    d -= facet * 0.85 * o.rough + flute * 0.5 * o.rough + mid * 0.32 + (noise3(x * 3.1, y * 2.7, z * 3.1 + s) - 0.5) * 0.12;
    return d + 0.13 * (1 - smooth(0, 0.16, crack)) * smooth(0.4, 0.7, noise3(x * 0.6, y * 0.6 + s, z * 0.6));
  };
}

function chimneySpecs() {
  const specs = [];
  { // Soldaki: ince boyunlu, yassı şapkalı, ön yüzüne kaya yaslanmış
    const body = column({ radius: [[-6, 5.2], [-3, 4.4], [0, 3.55], [3, 2.6], [5.6, 1.65], [7.6, 0.98], [9.1, 0.72], [10, 0.7]], axisX: [[-3, -0.2], [4, 0], [9, 0.35]], oval: [1, 0.92], top: 9.55, rough: 1, seed: 11 });
    const front = column({ radius: [[-6, 3.2], [0, 2.1], [2.6, 1.45], [4.1, 0.75], [5, 0.3]], axisX: [[0, 1.75], [4, 1.15]], axisZ: [[0, 2], [4, 1.45]], oval: [1, 0.9], top: 4.3, rough: 0.7, seed: 23 });
    const side = column({ radius: [[-6, 2.8], [0, 1.9], [4, 1], [6.2, 0.35]], axisX: [[0, -2], [6, -0.9]], axisZ: [[0, 0.9], [6, 0.3]], oval: [1, 1], top: 6.2, rough: 0.8, seed: 37 });
    const slab = boulder([1.15, 4.75, 1.75], [1.4, 0.6, 1.05], 0.5, 0.25, 0.25, 3.2, 0.7, 5);
    const cap = boulder([0.4, 10, 0], [1.75, 0.56, 1.4], -0.13, 0.2, 0.04, 2.7, 1, 2);
    specs.push({ x: -4.4, z: 0, y: -2.3, box: [[-6.4, -4.6, -5.8], [6.2, 11.2, 6]], stand: 4,
      body: (x, y, z) => Math.min(smin(smin(body(x, y, z), front(x, y, z), 0.35), side(x, y, z), 0.6), slab(x, y, z)), cap });
  }
  { // Sağdaki: sağa yatık, kalın gövdeli, eğik şapkalı
    const body = column({ radius: [[-5, 4.3], [-2, 3.7], [0, 3.15], [3, 2.45], [6, 1.72], [8.2, 1.25], [9.6, 1.02]], axisX: [[-2, -0.6], [0, -0.35], [5, 0.25], [9.5, 0.75]], oval: [0.98, 0.95], top: 9.75, rough: 0.85, seed: 52 });
    const hump = boulder([2.5, 0.5, -1.6], [2.1, 2.2, 1.9], 0.2, 0.4, 0, 2.1, 0.6, 8);
    const cap = boulder([0.75, 10.15, 0], [1.85, 0.56, 1.3], -0.36, -0.1, 0.05, 2.35, 0.75, 4);
    const lid = boulder([0.45, 10.68, -0.05], [1.05, 0.3, 0.85], -0.34, 0.1, 0.05, 2.5, 0.5, 14);
    specs.push({ x: 4.2, z: 0, y: -0.35, box: [[-5.4, -3.4, -5], [6, 11.8, 5]], stand: 3.6,
      body: (x, y, z) => smin(body(x, y, z), hump(x, y, z), 0.8), cap: (x, y, z) => Math.min(cap(x, y, z), lid(x, y, z)) });
  }
  { // Arkadaki küçük
    const body = column({ radius: [[-3, 2.6], [0, 1.85], [1.6, 1.3], [2.7, 0.8]], axisX: [[0, 0], [3, -0.1]], oval: [1, 0.95], top: 2.7, rough: 0.6, seed: 71 });
    const cap = boulder([-0.15, 3.25, 0], [1.25, 0.66, 1], 0.12, 0.3, 0, 3.6, 0.8, 9);
    specs.push({ x: 5.4, z: -23, y: 0.2, sink: true, box: [[-3.4, -2.6, -3.2], [3.4, 4.6, 3.2]], stand: 2.4, body, cap });
  }
  { // Tepedeki büyük blok
    const l = boulder([-0.95, 0.9, 0], [1.55, 1.9, 1.75], 0.08, 0.1, 0, 2.8, 0.8, 16);
    const r = boulder([1.35, 0.75, 0.1], [1.15, 1.6, 1.6], -0.1, 0.2, 0, 2.6, 0.8, 19);
    const cap = boulder([0.1, 3.95, 0], [2.35, 1.55, 1.9], -0.05, 0.12, 0, 4.6, 1, 12);
    specs.push({ x: 15.5, z: -19, y: 0.3, sink: true, box: [[-3.6, -1.6, -3], [3.6, 6.4, 3]], stand: 3, body: (x, y, z) => Math.min(l(x, y, z), r(x, y, z)), cap });
  }
  for (const s of specs) if (s.sink) s.y += ground(s.x, s.z);
  return specs;
}

/** Uzaklık alanını "surface nets" yöntemiyle üçgen ağına çevirir */
function meshFromField(spec, step) {
  const field = (x, y, z) => Math.min(spec.body(x, y, z), spec.cap(x, y, z));
  const [lo, hi] = spec.box;
  const nx = Math.ceil((hi[0] - lo[0]) / step) + 1, ny = Math.ceil((hi[1] - lo[1]) / step) + 1, nz = Math.ceil((hi[2] - lo[2]) / step) + 1;
  const vals = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
  const at = (i, j, k) => i + nx * (j + ny * k);
  // Yüzeyden uzak 5x5x5'lik bloklar tek örnekle geçilir
  const B = 5, reach = B * step * 0.9 + 0.75;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const mid = field(lo[0] + (i + 2) * step, lo[1] + (j + 2) * step, lo[2] + (k + 2) * step), skip = Math.abs(mid) > reach;
    for (let c = k; c < Math.min(k + B, nz); c++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++)
      vals[at(a, b, c)] = skip ? mid : field(lo[0] + a * step, lo[1] + b * step, lo[2] + c * step);
  }

  const pos = [], nor = [], info = [], index = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8), e = 0.06;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { v[c] = vals[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) neg++; }
    if (!neg || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, count = 0;
    for (const [a, b] of EDGES) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += lerp(a & 1, b & 1, t); sy += lerp((a >> 1) & 1, (b >> 1) & 1, t); sz += lerp(a >> 2, b >> 2, t); count++;
    }
    const x = lo[0] + (i + sx / count) * step, y = lo[1] + (j + sy / count) * step, z = lo[2] + (k + sz / count) * step;
    let gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e);
    const len = Math.hypot(gx, gy, gz) || 1; gx /= len; gy /= len; gz /= len;
    // Çevresel karartma: normal boyunca alanın ne kadar kapalı olduğu
    let shade = 1;
    for (const [d, w] of [[0.25, 0.3], [0.7, 0.35], [1.6, 0.35]]) {
      const qx = x + gx * d, qy = y + gy * d, qz = z + gz * d;
      const free = Math.min(field(qx, qy, qz), qy + spec.y - ground(qx + spec.x, qz + spec.z));
      shade -= w * clamp(1 - free / d, 0, 1);
    }
    id[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z); nor.push(gx, gy, gz);
    info.push(spec.cap(x, y, z) < spec.body(x, y, z) ? 1 : 0, clamp(shade, 0.12, 1));
  }
  const quad = (a, b, c, d, flip) => { if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = vals[at(i, j, k)] < 0;
    if (s !== vals[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== vals[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== vals[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 2));
  g.setIndex(index);
  return g;
}

/** Merkezde sık, uzakta seyrek kutupsal arazi ağı */
function terrainGeometry(rings, spokes, specs) {
  const count = rings * spokes, pos = new Float32Array(count * 3), info = new Float32Array(count * 4), index = [];
  const k = Math.log(5200 / 1.2 + 1) / (rings - 1), m = [0, 0, 0];
  for (let i = 0; i < rings; i++) {
    const r = 1.2 * (Math.exp(k * i) - 1) + 0.02;
    for (let j = 0; j < spokes; j++) {
      const a = (j / spokes) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, n = i * spokes + j;
      pos[n * 3] = x; pos[n * 3 + 1] = ground(x, z, m); pos[n * 3 + 2] = z;
      let shade = 1;
      if (r < 45) for (const s of specs) {
        const dx = x - s.x, dz = z - s.z;
        if (Math.hypot(dx, dz) < 9) shade = Math.min(shade, 0.35 + 0.65 * smooth(-0.1, 1.8, s.body(dx, pos[n * 3 + 1] - s.y + 0.2, dz)));
      }
      info.set([m[0], m[1], m[2], shade], n * 4);
      if (i < rings - 1) {
        const b = i * spokes + ((j + 1) % spokes);
        index.push(n, b, n + spokes, b, b + spokes, n + spokes);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('info', new THREE.BufferAttribute(info, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Erciyes: sırtları olan sönmüş volkan */
function erciyesGeometry() {
  const R = 90, S = 220, pos = [], index = [];
  for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) {
    const t = i / (R - 1), a = (j / S) * Math.PI * 2, r = t * 3300, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const cone = (1 - t) ** 1.9;
    const spur = billow(Math.cos(a) * 3.2 + t * 1.1, Math.sin(a) * 3.2 + t, 8) * 0.6 + billow(x * 0.004, z * 0.004, 12) * 0.4;
    let h = 960 * cone + (spur - 0.4) * 300 * t ** 0.5 * (1 - t) ** 1.6;
    h += 130 * Math.exp(-(((x - 620) / 330) ** 2) - (z / 420) ** 2) + (noise3(x * 0.011, 3, z * 0.011) - 0.5) * 90 * (1 - t) ** 2;
    pos.push(x, h, z);
    if (i < R - 1) { const n = i * S + j, b = i * S + ((j + 1) % S); index.push(n, b, n + S, b, b + S, n + S); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}
