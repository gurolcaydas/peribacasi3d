// Çevre: çalılar, ağaçlar, otlar, kasaba, lambalar, yıldızlar ve kar.

const rnd = makeRng(386);
const between = (a, b) => a + (b - a) * rnd();
const matrixAt = (x, y, z, ry, sx, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

/** Verilen merkezlere küçük yaprak dörtgenleri yerleştirir */
function leafGeometry(centers, size) {
  const pos = [], nor = [], root = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [c, n] of centers) {
    e.set(between(-1.3, 1.3), between(0, 6.3), between(-1, 1)); q.setFromEuler(e);
    const s = size * between(0.6, 1.3);
    for (const [a, b] of [[0, -1], [0.5, 0], [0, 1], [0, -1], [0, 1], [-0.5, 0]]) {
      v.set(a * s, b * s, 0).applyQuaternion(q);
      pos.push(c.x + v.x, c.y + v.y, c.z + v.z); nor.push(n.x, n.y, n.z); root.push(c.x, c.y, c.z);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a] of [['position', pos], ['normal', nor], ['root', root]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return g;
}

function bushGeometry(count, size) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const a = between(0, 6.283), u = between(-0.1, 1), k = Math.sqrt(1 - u * u), r = between(0.55, 1) * (0.8 + 0.3 * Math.sin(a * 3) * k);
    const n = new THREE.Vector3(Math.cos(a) * k, u, Math.sin(a) * k);
    list.push([new THREE.Vector3(n.x * r, n.y * r * 0.75 + 0.1, n.z * r), n]);
  }
  return leafGeometry(list, size);
}

function grassGeometry(blades) {
  const pos = [], nor = [], root = [];
  for (let i = 0; i < blades; i++) {
    const a = between(0, 6.283), r = between(0, 0.22), x = Math.cos(a) * r, z = Math.sin(a) * r, h = between(0.35, 1), w = 0.018, t = between(0, 6.283), l = between(0.1, 0.4) * h;
    pos.push(x - Math.cos(t) * w, -0.05, z - Math.sin(t) * w, x + Math.cos(t) * w, -0.05, z + Math.sin(t) * w, x + Math.cos(a) * l, h, z + Math.sin(a) * l);
    for (let k = 0; k < 3; k++) { nor.push(0.2 * Math.cos(a), 0.95, 0.2 * Math.sin(a)); root.push(x, 0, z); }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a] of [['position', pos], ['normal', nor], ['root', root]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return g;
}

/** Dallarını kendi üreten ağaç: kışın yalnızca dallar kalır */
function branchingTree(height, depth) {
  const parts = [], leaves = [], up = new THREE.Vector3(0, 1, 0);
  const grow = (from, dir, len, rad, level) => {
    const to = from.clone().addScaledVector(dir, len);
    const g = new THREE.CylinderGeometry(rad * 0.62, rad, len, level > 2 ? 3 : 5, 1, true);
    g.applyMatrix4(new THREE.Matrix4().compose(from.clone().lerp(to, 0.5), new THREE.Quaternion().setFromUnitVectors(up, dir), new THREE.Vector3(1, 1, 1)));
    parts.push(g);
    if (level >= depth - 2) for (let i = 0; i < 7; i++) {
      const p = from.clone().lerp(to, rnd()).add(new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).multiplyScalar(height * 0.075));
      leaves.push([p, p.clone().sub(new THREE.Vector3(0, height * 0.4, 0)).normalize()]);
    }
    if (level === depth) return;
    const n = level === 0 ? 5 : level < 3 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const d = dir.clone().add(new THREE.Vector3(between(-1, 1), between(-0.25, 0.7), between(-1, 1)).multiplyScalar(level === 0 ? 1.1 : 0.75)).normalize();
      grow(from.clone().lerp(to, between(0.6, 1)), d, len * between(0.62, 0.85), rad * 0.6, level + 1);
    }
  };
  grow(new THREE.Vector3(0, -0.2, 0), up.clone(), height * 0.26, height * 0.028, 0);
  const pos = [], nor = [];
  for (const p of parts) { const f = p.toNonIndexed(); pos.push(...f.attributes.position.array); nor.push(...f.attributes.normal.array); }
  const wood = new THREE.BufferGeometry();
  wood.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wood.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return { wood, leaves: leafGeometry(leaves, height * 0.036) };
}

function instanced(geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  items.forEach(({ m, c }, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c); });
  mesh.frustumCulled = false;
  return mesh;
}

/** Bitki örtüsüne göre rastgele nokta seçer */
function scatter(count, rMin, rMax, accept, make) {
  const items = [], m = [0, 0, 0];
  for (let tries = 0; items.length < count && tries < count * 14; tries++) {
    const r = Math.sqrt(between(rMin * rMin, rMax * rMax)), a = between(0, 6.283), x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = ground(x, z, m);
    if (accept(m, x, z)) items.push(make(x, y, z));
  }
  return items;
}

const tone = (h, s, l) => new THREE.Color().setHSL(h + between(-0.02, 0.02), s * between(0.8, 1.2), l * between(0.7, 1.3));

function buildPlants(scene, specs, q) {
  const free = (x, z) => specs.every(s => Math.hypot(x - s.x, z - s.z) > s.stand * 0.95);
  const add = (mesh, cast) => { mesh.castShadow = cast; mesh.receiveShadow = true; scene.add(mesh); return mesh; };

  const scrub = plantMaterial({ sway: 0.03, shrink: 0.45 });
  add(instanced(bushGeometry(150, 0.2), scrub, scatter(620 * q, 5, 65, (m, x, z) => m[2] > 0.3 && free(x, z),
    (x, y, z) => { const s = between(0.25, 0.85); return { m: matrixAt(x, y - 0.1 * s, z, between(0, 6), s, s * between(0.7, 1.1)), c: tone(0.17, 0.34, 0.2) }; })), true);
  add(instanced(bushGeometry(46, 0.42), scrub, scatter(2600 * q, 60, 330, m => m[2] > 0.28,
    (x, y, z) => { const s = between(0.5, 1.9); return { m: matrixAt(x, y - 0.1, z, between(0, 6), s), c: tone(0.18, 0.32, 0.18) }; })), false);

  const grass = plantMaterial({ sway: 0.12, winter: '.40,.31,.19', shrink: 0.35, snow: 0.2 });
  add(instanced(grassGeometry(16), grass, scatter(9000 * q, 3, 48, (m, x, z) => (m[2] > 0.25 || (m[1] > 0.02 && m[1] < 0.75)) && free(x, z),
    (x, y, z) => { const s = between(0.18, 0.5); return { m: matrixAt(x, y, z, between(0, 6), s), c: tone(rnd() < 0.4 ? 0.19 : 0.125, 0.4, 0.27) }; })), false);

  // Vadideki bahçeler ve kavaklar
  const crown = plantMaterial({ sway: 0.02, winter: '.21,.165,.13', shrink: 0.32, snow: 0.35 });
  const orchard = (m, x, z) => m[0] < 0.4 && noise3(x * 0.011, 4, z * 0.011) > 0.45;
  add(instanced(bushGeometry(80, 0.4), crown, scatter(2300 * q, 130, 760, orchard, (x, y, z) => {
    const tall = rnd() < 0.16, s = between(1.6, 3.6);
    return { m: matrixAt(x, y + s * (tall ? 0.8 : 0.35), z, between(0, 6), tall ? s * 0.5 : s, tall ? s * 2.6 : s), c: tone(0.25, 0.4, 0.17) };
  })), false);

  const bark = plainMaterial({ color: 0x4a3427, roughness: 1 });
  const leaf = plantMaterial({ sway: 0.03, shrink: 1, snow: 0 });
  for (const [x, z, h, turn] of [[-3.7, 7.6, 3.4, 0], [-9.5, 9.5, 2.6, 2], [12.5, 2.2, 2.2, 4], [-15, -7, 3.2, 1]]) {
    const t = branchingTree(h, 5), y = ground(x, z);
    t.leaves.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(t.leaves.attributes.position.count * 3).fill(1), 3));
    for (const [g, mat] of [[t.wood, bark], [t.leaves, leaf]]) {
      const mesh = new THREE.Mesh(g, mat); mesh.position.set(x, y, z); mesh.rotation.y = turn; add(mesh, true);
    }
  }
  leaf.color.set(0x46591f);
}

function glowPoints(list, material) {
  const g = new THREE.BufferGeometry(), pos = [], tint = [];
  for (const [x, y, z, c, size] of list) { pos.push(x, y, z); tint.push(c[0], c[1], c[2], size); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4));
  const p = new THREE.Points(g, material); p.frustumCulled = false;
  return p;
}

function buildTown(scene, lamps) {
  const houses = [], lights = [], m = [0, 0, 0];
  const hues = [0xb59a7c, 0xc4ad8f, 0xa08468, 0xcdbda4, 0x9c7360];
  for (let i = 0; i < 340; i++) {
    const c = i % 3, x = [-330, -190, -470][c] + (rnd() + rnd() - 1) * 170, z = [-400, -520, -250][c] + (rnd() + rnd() - 1) * 120, y = ground(x, z, m);
    const w = between(5, 11), h = between(3, 6.5);
    houses.push({ m: matrixAt(x, y + h / 2 - 0.6, z, between(-0.4, 0.4), w, h, between(5, 9)), c: new THREE.Color(hues[(rnd() * 5) | 0]).multiplyScalar(0.62) });
    if (rnd() < 0.8) lights.push([x + between(-8, 8), y + h + 1, z + 8, rnd() < 0.82 ? [1, 0.55, 0.17] : [0.8, 0.9, 1], between(5, 13)]);
  }
  for (let i = 0; i < 70; i++) { // Vadi yolu
    const t = i / 69, x = lerp(-620, 60, t), z = -300 - 60 * Math.sin(t * 4) - 60 * t;
    lights.push([x, ground(x, z) + 7, z, [1, 0.5, 0.13], 11]);
  }
  const mesh = instanced(new THREE.BoxGeometry(1, 1, 1), plainMaterial({ color: 0xffffff, roughness: 0.95 }), houses);
  scene.add(mesh);

  const dark = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.5, metalness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.35, metalness: 0.8 });
  const bulb = new THREE.MeshStandardMaterial({ color: 0xe8e4da, emissive: 0xffb25a, emissiveIntensity: 0 });
  const part = (g, mat, x, y, z) => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = true; scene.add(o); return o; };
  const post = new THREE.CylinderGeometry(0.055, 0.065, 0.95, 12), glass = new THREE.CylinderGeometry(0.075, 0.075, 0.17, 14);
  const hat = new THREE.SphereGeometry(0.12, 16, 8, 0, 6.3, 0, 1.57), ring = new THREE.TorusGeometry(0.24, 0.016, 6, 28), foot = new THREE.CylinderGeometry(0.17, 0.19, 0.08, 16);
  for (const [x, z] of lamps) {
    const y = ground(x, z);
    part(post, dark, x, y + 0.47, z); part(foot, dark, x, y + 0.04, z); part(glass, bulb, x, y + 1.03, z); part(hat, steel, x, y + 1.11, z);
    part(ring, steel, x, y + 0.2, z).rotation.x = Math.PI / 2;
    lights.push([x, y + 1.04, z, [1, 0.62, 0.26], 0.9]);
  }
  { // Seyir dürbünü
    const x = -2.3, z = 15.6, y = ground(x, z);
    part(new THREE.CylinderGeometry(0.12, 0.16, 1.1, 12), steel, x, y + 0.55, z);
    const tube = part(new THREE.CylinderGeometry(0.09, 0.07, 0.55, 14), steel, x, y + 1.25, z);
    tube.rotation.set(Math.PI / 2 - 0.1, 0, 0.5);
  }
  return { lights, bulb };
}

function buildSkyPoints(scene) {
  const stars = [];
  for (let i = 0; i < 2600; i++) {
    const band = i % 3 === 0; // Samanyolu kuşağı
    let v = new THREE.Vector3(between(-1, 1), band ? (rnd() + rnd() + rnd() - 1.5) * 0.22 : between(-1, 1), between(-1, 1)).normalize();
    if (band) v.applyEuler(new THREE.Euler(0.5, 0, 1.0));
    if (v.y < 0.01) v.y = -v.y;
    const b = 0.12 + 0.88 * rnd() ** 7, t = rnd();
    stars.push([v.x * 9000, v.y * 9000, v.z * 9000, [b * lerp(1, 0.75, t), b * 0.88, b * lerp(0.75, 1, t)], 1.3 + 2.4 * b]);
  }
  const mat = glowMaterial(`
    vC=tint;float tw=.8+.2*sin(uTime*2.+position.x);vC.rgb*=tw*smoothstep(.55,1.,uNight)*(1.-uOver)*smoothstep(0.,1400.,position.y);
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_PointSize=tint.w*uPx;`,
  'gl_FragColor=vec4(vC.rgb*(1.-r*r),1.);');
  scene.add(glowPoints(stars, mat));
  return mat;
}

function buildSnowfall(scene) {
  const flakes = [];
  for (let i = 0; i < 7000; i++) flakes.push([between(0, 44), between(0, 26), between(0, 44), [rnd(), rnd(), rnd()], between(0.035, 0.085)]);
  const mat = glowMaterial(`
    vec3 box=vec3(44.,26.,44.),p=position;
    p.y-=uTime*(1.1+tint.x*.8);p.x+=uTime*.7+sin(uTime*.9+tint.y*6.)*.5;p.z+=cos(uTime*.8+tint.z*6.)*.5;
    p=mod(p-cameraPosition,box)-box*.5+cameraPosition;
    vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
    gl_PointSize=clamp(tint.w*uPx*760./-mv.z,1.,14.);vC=vec4(mix(vec3(.95),vec3(.42,.46,.55),uNight),uOver*.85*smoothstep(.6,2.,-mv.z));`,
  'gl_FragColor=vec4(vC.rgb,vC.a*(1.-r*r));', THREE.NormalBlending);
  const p = glowPoints(flakes, mat); scene.add(p);
  return p;
}
