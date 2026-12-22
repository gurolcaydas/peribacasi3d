// Sahne: ışık, zaman, mevsim, kamera ve arayüz.
{
const $ = id => document.getElementById(id);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;

const state = { hour: 16.2, part: 'gunduz', winter: false, snowing: false, mode: 'orbit' };
const live = { hour: 16.2, winter: 0, over: 0 };
let renderer, scene, camera, sun, hemi, spots, bulb, skyPts, townPts, snowPts, specs, lightDirty = true;

// ---------- Güneş ve gökyüzü ----------

/** Ürgüp enleminde (38,6° K) güneşin yönü; w: 0 yaz, 1 kış gündönümü */
function sunDirection(hour, w, out) {
  const rad = Math.PI / 180, lat = 38.6 * rad, dec = lerp(23.4, -23.4, w) * rad, ha = (hour - 12.67) * 15 * rad;
  const east = -Math.cos(dec) * Math.sin(ha);
  const north = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(ha) * Math.sin(lat);
  const up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
  return out.set(-north, up, -east);
}

function sunsetHour(w) {
  const v = V3(0, 0, 0);
  for (let h = 15; h < 22; h += 0.05) if (sunDirection(h, w, v).y < 0.045) return h;
  return 19;
}

// Güneş yüksekliği (derece), tepe rengi, ufuk rengi, güneş çevresi, güneş ışığı ve şiddeti
const SKY = [
  [-90, [0.0025, 0.0045, 0.013], [0.009, 0.013, 0.028], [0, 0, 0], [1, 0.4, 0.2], 0],
  [-14, [0.003, 0.006, 0.018], [0.013, 0.018, 0.038], [0, 0, 0], [1, 0.4, 0.2], 0],
  [-7, [0.018, 0.035, 0.10], [0.10, 0.09, 0.14], [0.22, 0.07, 0.04], [1, 0.4, 0.2], 0],
  [-1, [0.07, 0.14, 0.30], [0.36, 0.27, 0.29], [0.75, 0.26, 0.08], [1, 0.38, 0.16], 0],
  [3, [0.09, 0.20, 0.44], [0.50, 0.40, 0.38], [0.85, 0.36, 0.10], [1, 0.50, 0.24], 2.6],
  [12, [0.09, 0.24, 0.58], [0.46, 0.55, 0.66], [0.45, 0.28, 0.12], [1, 0.74, 0.50], 3.7],
  [32, [0.065, 0.20, 0.57], [0.36, 0.53, 0.74], [0.22, 0.18, 0.12], [1, 0.90, 0.76], 4.4],
  [90, [0.05, 0.17, 0.54], [0.33, 0.51, 0.74], [0.16, 0.15, 0.12], [1, 0.95, 0.87], 4.7],
];
const mix3 = (c, a, b, t) => c.setRGB(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));

function applyLight() {
  const s = sunDirection(live.hour, live.winter, U.uSun.value);
  const alt = Math.asin(clamp(s.y, -1, 1)) * 180 / Math.PI;
  let i = 1; while (i < SKY.length - 1 && alt > SKY[i][0]) i++;
  const a = SKY[i - 1], b = SKY[i], t = clamp((alt - a[0]) / (b[0] - a[0]), 0, 1);
  mix3(U.uZen.value, a[1], b[1], t); mix3(U.uHor.value, a[2], b[2], t); mix3(U.uGlow.value, a[3], b[3], t);
  const night = smooth(0, -9, alt), lamp = smooth(3, -5, alt), over = live.over;
  U.uNight.value = night; U.uSnow.value = live.winter; U.uOver.value = over;
  const grey = U.uHor.value.r * 0.3 + U.uHor.value.g * 0.6 + U.uHor.value.b * 0.1;
  const cloud = new THREE.Color(grey * 0.92, grey * 0.98, grey * 1.08);
  U.uZen.value.lerp(cloud, over * 0.9); U.uHor.value.lerp(cloud, over); U.uGlow.value.multiplyScalar(1 - over);

  // Tek yönlü ışık: gündüz güneş, gece ay
  const moonlit = alt < -4;
  const dir = moonlit ? U.uMoon.value : s;
  if (moonlit) { sun.color.setRGB(0.55, 0.70, 1); sun.intensity = 0.34 * smooth(-4, -10, alt); }
  else { mix3(sun.color, a[4], b[4], t); sun.intensity = lerp(a[5], b[5], t); }
  sun.intensity *= 1 - over * 0.9;
  sun.position.copy(sun.target.position).addScaledVector(dir, 150);

  hemi.color.copy(U.uZen.value).lerp(U.uHor.value, 0.55);
  const bounce = lerp(0.55, 0.95, live.winter);
  hemi.groundColor.copy(U.uHor.value).multiply(new THREE.Color(0.75, 0.6, 0.46)).lerp(U.uHor.value, live.winter * 0.6).multiplyScalar(bounce);
  hemi.intensity = lerp(1.75, 3.2, night) + over * 0.5;
  for (const l of spots) l.intensity = l.userData.power * lamp;
  bulb.emissiveIntensity = 3 * lamp;
  renderer.toneMappingExposure = lerp(1, 1.5, night) * lerp(1, 0.86, live.winter * (1 - night));
  renderer.shadowMap.needsUpdate = true;
  snowPts.visible = over > 0.01;
  townPts.visible = night > 0.01 || lamp > 0.01;
}

// ---------- Kurulum ----------

function build(step) {
  const q = small ? 0.55 : 1;
  const jobs = [
    ['Gökyüzü kuruluyor', () => {
      renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(42, 1, 0.15, 15000);
      U.uNoise.value = noiseTexture();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), skyMaterial());
      dome.frustumCulled = false; dome.renderOrder = 1; scene.add(dome);
      skyPts = buildSkyPoints(scene);
    }],
    ['Kayalar yontuluyor', () => {
      specs = chimneySpecs();
      const mat = rockMaterial();
      specs.forEach((s, i) => {
        const mesh = new THREE.Mesh(meshFromField(s, (small ? 0.17 : 0.115) * (i > 1 ? 0.8 : 1)), mat);
        mesh.position.set(s.x, s.y, s.z); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
      });
    }],
    ['Vadi oyuluyor', () => {
      const land = new THREE.Mesh(terrainGeometry(small ? 270 : 400, small ? 360 : 560, specs), groundMaterial());
      land.receiveShadow = land.castShadow = true; land.frustumCulled = false; scene.add(land);
      const peak = new THREE.Mesh(erciyesGeometry(), mountainMaterial());
      peak.position.set(-420, -60, -6900); scene.add(peak);
    }],
    ['Çalılar dikiliyor', () => buildPlants(scene, specs, q)],
    ['Işıklar yakılıyor', () => {
      const town = buildTown(scene, [[0.9, 9.2], [-1.9, 13], [-2.9, 19.5], [8.6, 6.4]]);
      bulb = town.bulb;
      const flood = [17, ground(17, -6) + 1.1, -6];
      town.lights.push([...flood, [0.75, 1, 0.95], 2.6]);
      townPts = glowPoints(town.lights, glowMaterial(`
        vec4 mv=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(tint.w*uPx*900./-mv.z,2.5*uPx,150.*uPx);vC=vec4(tint.rgb,uNight*(1.-.6*uOver));`,
      'float g=exp(-r*r*7.)*(1.-r)+smoothstep(.28,.05,r);gl_FragColor=vec4(vC.rgb*g*vC.a,1.);'));
      scene.add(townPts); snowPts = buildSnowfall(scene);

      hemi = new THREE.HemisphereLight(); scene.add(hemi);
      sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.target.position.set(2, 0, -5);
      sun.shadow.mapSize.setScalar(small ? 2048 : 4096); sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0004;
      Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 20, far: 290 });
      scene.add(sun, sun.target);

      const amber = 0xff7612, white = 0xdfeaff;
      spots = [ // renk, konum, hedef, güç, açı, gölge
        [amber, [0.1, -0.5, 2.2], [-3.4, 4, 0], 620, 0.75], [amber, [0.3, -0.4, 1.6], [3.6, 3.6, 0], 520, 0.7],
        [amber, [-10.5, -2.2, 2.5], [-4.2, 6.5, 0], 1700, 0.5], [amber, [9.6, 2, -1.6], [4.9, 8, 0], 1300, 0.5],
        [white, [-8, -1.2, 16], [0.5, 4.5, 0], 1000, 0.5, true], [0xd9fff4, flood, [4, 3, -3], 520, 0.7],
      ].map(([c, p, to, power, angle, shadow]) => {
        const l = new THREE.SpotLight(c, 0, 70, angle, 0.7, 2);
        l.position.set(...p); l.target.position.set(...to); l.userData.power = power;
        if (shadow) { l.castShadow = true; l.shadow.mapSize.setScalar(1024); l.shadow.bias = -0.002; l.shadow.normalBias = 0.05; l.shadow.camera.near = 2; }
        scene.add(l, l.target);
        return l;
      });
    }],
  ];
  const run = i => {
    if (i === jobs.length) return step(1, ''), start();
    step(i / jobs.length, jobs[i][0]);
    setTimeout(() => { try { jobs[i][1](); } catch (e) { return fail(e); } run(i + 1); }, 30);
  };
  run(0);
}

function fail(e) {
  console.error(e);
  $('step').textContent = 'Sahne açılamadı. Tarayıcınızda WebGL 2 desteği ve donanım hızlandırma açık olmalı.';
  $('bar').hidden = true;
}

// ---------- Kamera ----------

const VIEWS = {
  teras: { p: [3.4, 3.4, 27], t: [0.6, 3.6, 0] },
  yakin: { p: [0.2, 5.4, 16.5], t: [0.1, 5.7, 0] },
  vadi: { p: [-17, -1, 16], t: [-0.8, 3.4, 0] },
  sirt: { p: [21, 12.5, 12], t: [0, 3, -3] },
  kus: { p: [27, 34, 42], t: [0, 0, -6] },
};
const target = V3(0.6, 3.6, 0), orb = { yaw: 0, pitch: 0, dist: 27 }, goal = { yaw: 0, pitch: 0, dist: 27, t: target.clone() };
const walker = { p: V3(2.5, 1.7, 22), yaw: 0, pitch: 0.08 }, keys = new Set(), stick = { x: 0, y: 0 };
let flight = null;

function orbitFrom(p, t, o) {
  const d = p.clone().sub(t); o.dist = d.length(); o.yaw = Math.atan2(d.x, d.z); o.pitch = Math.asin(d.y / o.dist);
}
const orbitPoint = o => V3(Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch)).multiplyScalar(o.dist);

function fly(name) {
  const v = VIEWS[name], to = V3(...v.p), t = V3(...v.t);
  // Dar ekranda iki kaya da kadraja sığsın diye geri çekil
  if (camera.aspect < 1.1) to.sub(t).multiplyScalar(clamp(1.1 / camera.aspect, 1, 1.75)).add(t);
  setMode('orbit', true);
  goal.t.copy(t); const o = {}; orbitFrom(to, t, o);
  o.yaw = orb.yaw + Math.atan2(Math.sin(o.yaw - orb.yaw), Math.cos(o.yaw - orb.yaw));
  Object.assign(goal, o);
  flight = calm ? null : { k: 0, from: { ...orb, t: target.clone() } };
  if (calm) { Object.assign(orb, o); target.copy(t); }
}

function setMode(mode, quiet) {
  if (state.mode !== mode) {
    state.mode = mode; flight = null;
    if (mode === 'walk') {
      const p = camera.position, far = Math.hypot(p.x, p.z) > 70 || p.y - ground(p.x, p.z) > 14;
      walker.p.set(far ? 2.5 : p.x, 0, far ? 22 : p.z); walker.p.y = far ? 1.7 : p.y;
      const d = V3(0, 3, 0).sub(V3(walker.p.x, ground(walker.p.x, walker.p.z) + 1.7, walker.p.z));
      walker.yaw = Math.atan2(-d.x, -d.z); walker.pitch = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.3, 0.5);
    } else if (!quiet) {
      const f = V3(0, 0, -1).applyQuaternion(camera.quaternion);
      target.copy(camera.position).addScaledVector(f, 14); target.y = Math.max(target.y, 1.5);
      orbitFrom(camera.position, target, orb); Object.assign(goal, orb); goal.t.copy(target);
      goal.t.set(0, 3.5, 0); orbitFrom(camera.position, goal.t, goal);
      goal.dist = clamp(goal.dist, 14, 150);
      goal.yaw = orb.yaw + Math.atan2(Math.sin(goal.yaw - orb.yaw), Math.cos(goal.yaw - orb.yaw));
    } else { orbitFrom(camera.position, target, orb); }
  }
  syncUi();
}

function walk(dt) {
  let f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - stick.y;
  let s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + stick.x;
  const n = Math.hypot(f, s);
  if (n > 0.05) {
    const v = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 9 : 4.2) * dt / Math.max(1, n);
    const dx = (-Math.sin(walker.yaw) * f + Math.cos(walker.yaw) * s) * v, dz = (-Math.cos(walker.yaw) * f - Math.sin(walker.yaw) * s) * v;
    walker.p.x += dx; walker.p.z += dz;
  }
  for (const c of specs) { // Kayaların içinden geçme
    const x = walker.p.x - c.x, z = walker.p.z - c.z, r = Math.hypot(x, z) || 1, min = c.stand + 0.9;
    if (r < min) { walker.p.x = c.x + x / r * min; walker.p.z = c.z + z / r * min; }
  }
  const r = Math.hypot(walker.p.x, walker.p.z);
  if (r > 170) { walker.p.x *= 170 / r; walker.p.z *= 170 / r; }
  const y = ground(walker.p.x, walker.p.z) + 1.7;
  walker.p.y += (y - walker.p.y) * (1 - Math.exp(-dt * 9));
  walker.p.y = Math.max(walker.p.y, y - 0.5);
  camera.position.copy(walker.p);
  camera.quaternion.setFromEuler(new THREE.Euler(walker.pitch, walker.yaw, 0, 'YXZ'));
}

function orbit(dt) {
  if (flight) {
    flight.k = Math.min(1, flight.k + dt / 2.2);
    const e = flight.k * flight.k * (3 - 2 * flight.k), a = flight.from;
    for (const k of ['yaw', 'pitch', 'dist']) orb[k] = lerp(a[k], goal[k], e);
    target.lerpVectors(a.t, goal.t, e);
    if (flight.k === 1) flight = null;
  } else {
    const e = 1 - Math.exp(-dt * 10);
    for (const k of ['yaw', 'pitch', 'dist']) orb[k] += (goal[k] - orb[k]) * e;
    target.lerp(goal.t, e);
  }
  camera.position.copy(target).add(orbitPoint(orb));
  const c = camera.position;
  for (const s of specs) { // Kamera kayanın içine girmesin
    const x = c.x - s.x, z = c.z - s.z, r = Math.hypot(x, z) || 1, min = s.stand + 0.8;
    if (r < min && c.y < s.y + s.box[1][1] + 1) { c.x = s.x + x / r * min; c.z = s.z + z / r * min; }
  }
  c.y = Math.max(c.y, ground(c.x, c.z) + 1);
  camera.lookAt(target);
}

// ---------- Girdi ----------

function bindInput() {
  const view = $('view'), fingers = new Map();
  let pinch = 0, middle = null;
  const pan = (dx, dy) => {
    const k = goal.dist * 0.0013, right = V3(1, 0, 0).applyQuaternion(camera.quaternion);
    goal.t.addScaledVector(right, -dx * k); goal.t.y += dy * k;
    goal.t.set(clamp(goal.t.x, -45, 45), clamp(goal.t.y, -8, 20), clamp(goal.t.z, -45, 45));
  };
  const zoom = f => { flight = null; goal.dist = clamp(goal.dist * f, 6, 150); };
  view.addEventListener('pointerdown', e => {
    view.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button });
    if (flight) { flight = null; Object.assign(goal, orb); goal.t.copy(target); }
    pinch = 0; middle = null; view.focus({ preventScroll: true }); $('hint').classList.add('gone');
  });
  view.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId); if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (state.mode === 'walk') {
      if (fingers.size > 1) return;
      walker.yaw += dx * 0.0042; walker.pitch = clamp(walker.pitch + dy * 0.0042, -1.3, 1.4); return;
    }
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (pinch) zoom(pinch / d);
      if (middle) pan(m.x - middle.x, m.y - middle.y);
      pinch = d; middle = m; return;
    }
    if (f.b === 2 || e.shiftKey) return pan(dx, dy);
    goal.yaw -= dx * 0.0055; goal.pitch = clamp(goal.pitch + dy * 0.0045, -0.35, 1.45);
  });
  for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, e => { fingers.delete(e.pointerId); pinch = 0; middle = null; });
  view.addEventListener('wheel', e => { e.preventDefault(); if (state.mode === 'orbit') zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0014)); }, { passive: false });
  view.addEventListener('contextmenu', e => e.preventDefault());

  const MOVE = /^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/;
  addEventListener('keydown', e => {
    if (e.target.matches?.('input') || e.ctrlKey || e.metaKey || e.altKey || !MOVE.test(e.code)) return;
    keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault();
    if (state.mode === 'orbit' && !e.code.startsWith('Shift')) setMode('walk');
    $('hint').classList.add('gone');
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const pad = $('stick'), knob = pad.firstElementChild;
  const move = e => {
    const b = pad.getBoundingClientRect(); let x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1;
    const n = Math.max(1, Math.hypot(x, y)); stick.x = x / n; stick.y = y / n;
    knob.style.transform = `translate(${stick.x * 34}px,${stick.y * 34}px)`;
  };
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); move(e); });
  pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) move(e); });
  for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => { stick.x = stick.y = 0; knob.style.transform = ''; });
}

// ---------- Arayüz ----------

const partHour = part => part === 'gece' ? 22 : part === 'batim' ? sunsetHour(+state.winter) : state.winter ? 14.4 : 16.2;

function syncUi() {
  for (const b of document.querySelectorAll('[data-part]')) b.setAttribute('aria-pressed', b.dataset.part === state.part);
  for (const b of document.querySelectorAll('[data-season]')) b.setAttribute('aria-pressed', (b.dataset.season === 'kis') === state.winter);
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === state.mode);
  $('snow').hidden = !state.winter; $('snow').setAttribute('aria-pressed', state.snowing);
  $('hour').value = state.hour;
  const m = Math.round(state.hour * 60) % 1440, text = `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('clock').textContent = text; $('hour').setAttribute('aria-valuetext', text);
  $('stick').hidden = state.mode !== 'walk' || !matchMedia('(pointer: coarse)').matches;
}

function bindUi() {
  document.querySelector('#panel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.part) { state.part = d.part; state.hour = partHour(d.part); }
    if (d.season) {
      state.winter = d.season === 'kis'; if (!state.winter) state.snowing = false;
      if (state.part) state.hour = partHour(state.part);
    }
    if (d.view) return fly(d.view);
    if (d.mode) return setMode(d.mode);
    if (b.id === 'snow') state.snowing = !state.snowing;
    syncUi();
  });
  $('hour').addEventListener('input', e => { state.hour = +e.target.value; state.part = ''; live.hour = state.hour; lightDirty = true; syncUi(); });
}

function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.fov = w < h ? 52 : 42;
  // Alttaki panelin kapladığı kadar görüntüyü yukarı kaydır
  const lift = Math.round($('panel').offsetHeight * 0.42);
  camera.setViewOffset(w, h, 0, lift, w, h);
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  const px = h * ratio / 900;
  for (const m of [skyPts, townPts.material, snowPts.material]) m.uniforms.uPx.value = m === skyPts ? ratio : px;
}

// ---------- Döngü ----------

let ratio = Math.min(devicePixelRatio || 1, small ? 1.6 : 2), last = 0, slow = 0, frames = 0;

function approach(key, to, rate, dt) {
  const d = to - live[key]; if (!d) return;
  live[key] = Math.abs(d) < 0.002 || calm ? to : live[key] + d * (1 - Math.exp(-dt * rate));
  lightDirty = true;
}

function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  const dt = Math.min(raw, 0.06);
  if (!calm) U.uTime.value += dt;
  approach('hour', state.hour, 1.8, dt); approach('winter', +state.winter, 1.5, dt); approach('over', +state.snowing, 1.5, dt);
  if (lightDirty) { applyLight(); lightDirty = false; }
  if (state.mode === 'walk') walk(dt); else orbit(dt);
  renderer.render(scene, camera);
  // Yavaş cihazda çözünürlüğü kademeli düşür
  if (raw < 0.5) { slow += raw; frames++; }
  if (frames === 45) {
    if (slow / frames > 0.03 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.82); resize(); }
    slow = frames = 0;
  }
}

function start() {
  resize(); bindInput(); bindUi();
  const old = window.claude?.hot?.data;
  if (old?.state) { Object.assign(state, old.state, { mode: 'orbit' }); Object.assign(live, { hour: state.hour, winter: +state.winter, over: +state.snowing }); }
  window.claude?.hot?.snapshot?.(() => ({ state }));
  fly('teras'); flight = null; Object.assign(orb, { yaw: goal.yaw, pitch: goal.pitch, dist: goal.dist }); target.copy(goal.t);
  addEventListener('resize', resize);
  syncUi();
  requestAnimationFrame(t => { last = t; frame(t); $('load').classList.add('gone'); });
  setTimeout(() => $('hint').classList.add('gone'), 12000);
}

build((p, text) => { $('fill').style.width = p * 100 + '%'; if (text) $('step').textContent = text; });
}
