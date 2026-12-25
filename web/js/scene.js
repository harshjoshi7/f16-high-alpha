// 3D view. The aircraft stays at the centre and the sky moves past it. Metres.
// X is forward, Y up and Z right for the aircraft; X is north, Y up and Z east for the world.
// The shape is a sketch with the right overall size (15 m long, 9.1 m span); only the surface angles come from the model.
import * as THREE from 'three';

const RAD = Math.PI / 180, TRAIL = 200, STREAKS = 220, BOX = 34;

// Flat plate from outline points: [x, right] when lying flat, [x, up] when upright
function plate(points, thickness, upright = false) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(...p))), { depth: thickness, bevelEnabled: false });
  g.translate(0, 0, -thickness / 2);
  if (!upright) g.rotateX(Math.PI / 2);
  return g;
}

// Skin through oval sections: [x, half width, bottom, top]
function loft(sections) {
  const N = 28, pos = [], idx = [];
  for (const [x, w, lo, hi] of sections) for (let i = 0; i < N; i++) {
    const a = 2 * Math.PI * i / N;
    pos.push(x, (lo + hi) / 2 + (hi - lo) / 2 * Math.sin(a), w * Math.cos(a));
  }
  for (let s = 0; s < sections.length - 1; s++) for (let i = 0; i < N; i++) {
    const a = s * N + i, b = s * N + (i + 1) % N;
    idx.push(a, b, a + N, b, b + N, a + N);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}


const SUN = new THREE.Vector3(0.52, 0.16, -0.84).normalize(), DECK = 4300;      // direction of the low sun; height of the clouds
const rgb = (r, g, b) => new THREE.Vector3(r, g, b);

// Evening sky over a layer of cloud, drawn on a dome: each pixel looks up where its line of sight meets the layer
const SKY = `
  varying vec3 dir; uniform vec3 sun; uniform vec3 at; uniform float deck; uniform sampler2D noise; uniform float plain;
  vec3 air(vec3 d) {
    float y = max(d.y, 0.0), s = max(dot(d, sun), 0.0);
    vec3 c = mix(vec3(0.80, 0.33, 0.16), vec3(0.27, 0.20, 0.37), smoothstep(0.0, 0.13, y));
    c = mix(c, vec3(0.055, 0.10, 0.28), smoothstep(0.08, 0.38, y)); c = mix(c, vec3(0.012, 0.03, 0.11), smoothstep(0.3, 0.95, y));
    float away = 0.5 - 0.5 * dot(normalize(d.xz), normalize(sun.xz));
    c = mix(c, c * vec3(0.38, 0.45, 0.80), away * (1.0 - 0.6 * y));
    return c + vec3(1.0, 0.62, 0.30) * (0.22 * pow(s, 14.0) + 0.5 * pow(s, 160.0)) + vec3(1.0, 0.93, 0.78) * smoothstep(0.99985, 0.99994, s) * 3.0;
  }
  float cloud(vec2 p) {
    float n = 0.0, a = 0.5; mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 6; i++) { n += a * texture2D(noise, p).r; p = m * p * 2.07 + 0.13; a *= 0.5; }
    return n;
  }
  void main() {
    vec3 d = normalize(dir), c = air(d);
    if (d.y < -0.002 && plain < 0.5) {
      float gap = max(at.y - deck, 60.0) / -d.y; vec2 p = (at.xz + d.xz * gap) / 150000.0;
      float n = cloud(p), lit = n - cloud(p + sun.xz * 0.004), body = smoothstep(0.38, 0.62, n);
      vec3 sea = mix(vec3(0.012, 0.025, 0.07), vec3(0.6, 0.25, 0.14), 0.3 * pow(max(dot(normalize(d.xz), normalize(sun.xz)), 0.0), 6.0));
      vec3 top = mix(vec3(0.07, 0.075, 0.17), vec3(0.62, 0.30, 0.22), clamp(0.40 + lit * 4.5, 0.0, 1.0));
      vec3 low = mix(sea, top, body);
      c = mix(low, air(normalize(vec3(d.x, 0.004, d.z))), 1.0 - exp(-gap / 70000.0));
    }
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

export class FlightScene {
  constructor(canvas) {
    this.canvas = canvas;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    } catch { this.renderer = null; }                    // no WebGL: the page shows a note and keeps its figures
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 6000);
    const sun = this.sun = new THREE.DirectionalLight(0xffa869, 5);
    sun.position.copy(SUN).multiplyScalar(60).add(new THREE.Vector3(0, 14, 0)); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 20, far: 100 }); sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
    this.buildSky();
    this.buildAircraft();
    this.buildMarks();
    this.trail = []; this.drift = new THREE.Vector3(); this.v = new THREE.Vector3(1, 0, 0);
  }

  buildSky() {
    const N = 128, px = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N * 4; i++) px[i] = 255 * Math.random();
    const noise = new THREE.DataTexture(px, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.magFilter = THREE.LinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
    const mat = this.sky = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { sun: { value: SUN }, at: { value: rgb(0, 9000, 0) }, deck: { value: DECK }, noise: { value: noise }, plain: { value: 0 } },
      vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }', fragmentShader: SKY });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), mat); dome.frustumCulled = false; dome.renderOrder = -10;
    this.scene.add(dome);
    if (!this.renderer) return;
    const pm = new THREE.PMREMGenerator(this.renderer), room = new THREE.Scene(); room.add(new THREE.Mesh(dome.geometry, mat));
    this.scene.environment = pm.fromScene(room, 0.02).texture; this.scene.environmentIntensity = 2.4;
  }

  buildAircraft() {
    const mat = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide, ...more });
    const skin = mat(0xaeb4b8, { roughness: 0.42, metalness: 0.35 }), moving = mat(0x939a9f, { roughness: 0.42, metalness: 0.35 }), dark = mat(0x23272d, { roughness: 0.6 }), glass = mat(0x3a2c14, { roughness: 0.06, metalness: 0.9 });
    const g = this.aircraft = new THREE.Group(), add = (geo, m) => g.add(new THREE.Mesh(geo, m));
    this.surfaces = {};
    const hinge = (name, geo, point, axis) => {
      geo.translate(...point.map(v => -v));
      const mesh = new THREE.Mesh(geo, moving);
      mesh.position.set(...point);
      this.surfaces[name] = { mesh, axis: new THREE.Vector3(...axis).normalize() };
      g.add(mesh);
    };
    add(loft([[8.6, 0.01, -0.12, -0.1], [7.8, 0.22, -0.32, 0.12], [6.6, 0.46, -0.55, 0.36], [5, 0.62, -0.68, 0.6], [3, 0.8, -0.72, 0.72],
      [0, 1.05, -0.75, 0.7], [-2.5, 1.0, -0.7, 0.62], [-4.6, 0.7, -0.6, 0.6], [-5.4, 0.56, -0.54, 0.56]]), skin);
    add(loft([[4.1, 0.62, -1.35, -0.5], [3.2, 0.66, -1.42, -0.4], [1, 0.8, -1.3, -0.3], [-1.6, 0.8, -0.8, 0]]), skin);        // intake duct
    add(loft([[4.12, 0.55, -1.27, -0.6], [4.11, 0.01, -0.94, -0.93]]), dark);
    const canopy = this.canopy = new THREE.Mesh(loft([[6.3, 0.02, 0.38, 0.4], [5.7, 0.34, 0.3, 0.86], [4.9, 0.42, 0.3, 1.08], [3.9, 0.4, 0.3, 1.04], [2.6, 0.12, 0.4, 0.78]]), glass); g.add(canopy);
    this.buildCockpit(mat);
    add(loft([[-5.3, 0.56, -0.54, 0.56], [-6.2, 0.42, -0.4, 0.42], [-6.1, 0.01, 0, 0.02]]), dark);                           // nozzle
    const k = Math.tan(40 * RAD), le = y => 3 - k * y;
    for (const s of [1, -1]) {
      const side = s > 0 ? 'R' : 'L', m = pts => pts.map(([x, y]) => [x, s * y]);
      add(plate(m([[5.4, 0.45], [3.4, 1.0], [le(1.25), 1.3], [-2, 1.3], [-2, 0.5]]), 0.1), skin);                              // strake
      add(plate(m([[le(1.2) - 0.55, 1.2], [le(4.57) - 0.22, 4.57], [-2, 4.57], [-2, 3.5], [-1.35, 3.5], [-1.25, 1.3], [-2, 1.3], [-2, 1.2]]), 0.12), skin);
      hinge('lef' + side, plate(m([[le(1.3), 1.3], [le(4.57), 4.57], [le(4.57) - 0.22, 4.57], [le(1.3) - 0.55, 1.3]]), 0.1), [le(1.3) - 0.55, 0, s * 1.3], [-s * 0.74, 0, 1]);
      hinge('ail' + side, plate(m([[-1.25, 1.32], [-1.35, 3.48], [-2, 3.48], [-2, 1.32]]), 0.09), [-1.3, 0, s * 1.3], [0, 0, 1]);
      hinge('stab' + side, plate(m([[-3.6, 1.0], [-5.1, 2.8], [-5.9, 2.8], [-5.9, 1.0]]), 0.1), [-4.9, 0, s], [0, 0, 1]);
      hinge('up' + side, plate(m([[-4.6, 0.62], [-4.6, 1.0], [-5.6, 1.0], [-5.6, 0.62]]), 0.05), [-4.6, 0.05, 0], [0, 0, 1]);    // speed brake
      hinge('down' + side, plate(m([[-4.6, 0.62], [-4.6, 1.0], [-5.6, 1.0], [-5.6, 0.62]]), 0.05), [-4.6, -0.05, 0], [0, 0, 1]);
      const fin = plate([[-3.2, 0], [-4.4, 0], [-4.4, -0.65], [-3.7, -0.65]], 0.06, true);
      fin.rotateX(-s * 0.26); fin.translate(0, -0.45, s * 0.6);
      add(fin, skin);
    }
    add(plate([[-0.6, 0.55], [-2.2, 1.0], [-4.9, 3.6], [-5.5, 3.6], [-4.6, 0.55]], 0.12, true), skin);
    hinge('rudder', plate([[-4.65, 0.75], [-5.45, 3.4], [-6.0, 3.4], [-5.4, 0.75]], 0.09, true), [-4.65, 0.75, 0], [-0.8, 2.65, 0]);
    // rails and missiles on the wing tips, nose probe
    for (const s of [1, -1]) {
      add(loft([[1.35, 0.01, -0.01, 0.01], [1.1, 0.07, -0.07, 0.07], [-1.7, 0.07, -0.07, 0.07], [-1.75, 0.01, -0.01, 0.01]]).translate(-0.7, 0, s * 4.7), mat(0xd9dcde));
      for (const up of [true, false]) for (const x of [0.2, -2.2]) add(plate([[x, -0.22], [x - 0.28, -0.3], [x - 0.28, 0.3], [x, 0.22]], 0.02, up).translate(0, 0, s * 4.7), dark);
    }
    add(loft([[9.5, 0.012, -0.12, -0.1], [8.5, 0.02, -0.13, -0.09]]), dark);
    const glow = this.burner = new THREE.Mesh(loft([[-5.7, 0.4, -0.38, 0.4], [-6.6, 0.3, -0.29, 0.3], [-9.4, 0.02, -0.02, 0.03]]), new THREE.MeshBasicMaterial({ color: 0xff9a4d, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(glow);
    g.traverse(m => { if (m.isMesh && m !== glow) m.castShadow = m.receiveShadow = true; });
    this.scene.add(g);
  }

  // what the pilot sees of the aircraft: the edge of the panel, the glass plate of the head-up display and the rails at the sides
  buildCockpit(mat) {
    const c = this.cockpit = new THREE.Group(), dark = mat(0x14171c, { roughness: 0.9, metalness: 0 }), edge = mat(0x3a4048, { roughness: 0.5, metalness: 0.4 });
    const add = (geo, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(geo, m); b.position.set(x, y, z); c.add(b); return b; };
    add(loft([[5.95, 0.10, 0.44, 0.50], [5.7, 0.24, 0.40, 0.57], [5.3, 0.33, 0.36, 0.665], [5.02, 0.35, 0.34, 0.675], [5.0, 0.33, 0.36, 0.655], [4.99, 0.01, 0.5, 0.51]]), dark);
    add(new THREE.BoxGeometry(0.2, 0.07, 0.16), edge, 5.08, 0.675);
    const glass = add(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ color: 0x9effc0, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }), 5.12, 0.865); glass.rotation.set(0, -Math.PI / 2, 0);
    for (const s of [1, -1]) {
      add(new THREE.BoxGeometry(0.02, 0.32, 0.012), edge, 5.12, 0.86, s * 0.155);
      add(plate([[5.75, 0.30], [5.2, 0.37], [4.2, 0.43], [3.0, 0.42], [3.0, 0.5], [4.2, 0.52], [5.2, 0.46], [5.75, 0.36]].map(([x, z]) => [x, s * z]), 0.07), dark, 0, 0.62);
    }
    add(new THREE.BoxGeometry(0.02, 0.012, 0.322), edge, 5.12, 1.02);
    c.visible = false; this.aircraft.add(c);
  }

  // where a direction (north, up, east) lies on the screen, in pixels from the middle; null behind the camera
  toScreen(d) { const p = d.clone().applyQuaternion(this.camera.quaternion.clone().invert()), f = this.H / 2 / Math.tan(this.camera.fov * RAD / 2); return { x: f * p.x / Math.max(1e-3, Math.abs(p.z)), y: -f * p.y / Math.max(1e-3, Math.abs(p.z)), ahead: p.z < -0.02 }; }

  buildMarks() {
    const strip = (color, opacity, n) => { const geo = new THREE.BufferGeometry(), idx = []; geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 8), 4));
      for (let i = 0; i < n - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })); m.frustumCulled = false; this.scene.add(m); return m; };
    this.tips = [strip(0xffffff, 0.75, TRAIL), strip(0xffffff, 0.75, TRAIL)];
    // air moving past the aircraft
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(STREAKS * 8), 4));
    this.seeds = Array.from({ length: STREAKS }, () => new THREE.Vector3((Math.random() - 0.5) * BOX, (Math.random() - 0.5) * BOX, (Math.random() - 0.5) * BOX));
    this.air = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false })); this.air.frustumCulled = false; this.scene.add(this.air);
    // the angle between the nose and the path
    const arrow = color => { const a = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 11, color, 1, 0.5); for (const p of [a.line, a.cone]) { p.material.transparent = true; p.material.depthTest = false; } a.renderOrder = 5; this.scene.add(a); return a; };
    this.nose = arrow(0xffffff); this.going = arrow(0xffd23f);
    const fan = new THREE.BufferGeometry(), idx = []; fan.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3)); for (let i = 1; i < 25; i++) idx.push(0, i, i + 1); fan.setIndex(idx);
    this.fan = new THREE.Mesh(fan, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, side: THREE.DoubleSide, depthWrite: false })); this.fan.frustumCulled = false; this.scene.add(this.fan);
  }

  attitude(o) { const [w, x, y, z] = o.quat; return new THREE.Quaternion(x, -z, y, w); }

  // samples: [{ o, place }] up to the moment shown, place in metres north, up and east of the start
  path(samples) { this.trail = samples.slice(-TRAIL).map(({ o, place }) => [place, new THREE.Vector3(-0.6, 0, 4.7).applyQuaternion(this.attitude(o)), new THREE.Vector3(-0.6, 0, -4.7).applyQuaternion(this.attitude(o))]); }

  // view: az, el (degrees, seen from), dist, ox, oy (shift, half screens), marks 0..1; dt seconds since the last picture
  show(o, place, view, dt) {
    const q = this.attitude(o);
    this.aircraft.quaternion.copy(q);
    const set = (name, degrees) => { const s = this.surfaces[name]; s.mesh.quaternion.setFromAxisAngle(s.axis, degrees * RAD); };
    const flap = o.brake / 3;
    set('stabR', o.dh + o.dd); set('stabL', o.dh - o.dd);
    set('ailR', o.da + flap); set('ailL', -o.da + flap);
    set('lefR', -o.lef); set('lefL', -o.lef);
    set('rudder', -o.dr);
    for (const s of 'RL') { set('up' + s, -o.brake / 2); set('down' + s, o.brake / 2); }
    this.burner.material.opacity = Math.min(0.9, 0.12 + (o.power ?? 0) / 110);
    const nose = new THREE.Vector3(1, 0, 0).applyQuaternion(q), v = this.v.set(o.vNed[0], -o.vNed[2], o.vNed[1]), speed = v.length(), way = v.clone().normalize();
    this.nose.setDirection(nose); this.going.setDirection(way);
    for (const a of [this.nose, this.going]) { a.visible = view.marks > 0.01; a.line.material.opacity = a.cone.material.opacity = view.marks; }
    const f = this.fan.geometry.attributes.position, ang = nose.angleTo(way);
    for (let i = 0; i <= 24; i++) { const t = i / 24, s = Math.sin(ang) || 1, p = nose.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(way, Math.sin(t * ang) / s).multiplyScalar(ang < 0.01 ? 0 : 8); f.setXYZ(i + 1, p.x, p.y, p.z); }
    f.needsUpdate = true; this.fan.material.opacity = 0.34 * view.marks; this.fan.visible = view.marks > 0.01;
    this.middle = nose.clone().add(way).normalize().multiplyScalar(9.4);
    // the vapour from the wing tips fades with age
    const n = this.trail.length;
    this.tips.forEach((m, k) => {
      const p = m.geometry.attributes.position, c = m.geometry.attributes.color;
      this.trail.forEach(([at, right, left], i) => {
        const tip = k ? left : right, age = n - 1 - i, wide = 0.012 + age * 0.0006, x = at[0] - place[0] + tip.x, y = at[1] - place[1] + tip.y, z = at[2] - place[2] + tip.z;
        p.setXYZ(2 * i, x - tip.x * wide, y - tip.y * wide, z - tip.z * wide); p.setXYZ(2 * i + 1, x + tip.x * wide, y + tip.y * wide, z + tip.z * wide);
        const a = Math.max(0, 1 - age / TRAIL) ** 1.5 * Math.min(1, Math.max(0, (o.alpha - 6) / 10)); c.setXYZW(2 * i, 1, 1, 1, a); c.setXYZW(2 * i + 1, 1, 1, 1, a);
      });
      p.needsUpdate = c.needsUpdate = true; m.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    });
    // streaks of air, longer when faster
    this.drift.addScaledVector(v, -dt * 0.35);
    const ap = this.air.geometry.attributes.position, ac = this.air.geometry.attributes.color, len = 0.6 + speed * 0.018, wrap = x => ((x % BOX) + 1.5 * BOX) % BOX - BOX / 2;
    this.seeds.forEach((s, i) => {
      const x = wrap(s.x + this.drift.x), y = wrap(s.y + this.drift.y), z = wrap(s.z + this.drift.z), r = Math.hypot(x, y, z), a = 0.5 * Math.min(1, Math.max(0, (BOX / 2 - r) / 5)) * Math.min(1, speed / 60) * (view.air ?? 1);
      ap.setXYZ(2 * i, x, y, z); ap.setXYZ(2 * i + 1, x - way.x * len, y - way.y * len, z - way.z * len); ac.setXYZW(2 * i, 1, 1, 1, a); ac.setXYZW(2 * i + 1, 1, 1, 1, 0);
    });
    ap.needsUpdate = ac.needsUpdate = true;
    // camera: in the pilot's seat, or outside
    this.cockpit.visible = !!view.pilot; this.canopy.visible = !view.pilot; this.camera.fov = view.pilot ? 62 : 32; this.camera.near = view.pilot ? 0.08 : 0.5;
    if (view.pilot) {
      this.camera.position.set(4.35, 0.88, 0).applyQuaternion(q); this.camera.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(view.el * RAD, -Math.PI / 2 - view.az * RAD, 0, 'YXZ')));
      this.camera.clearViewOffset();
    } else {
    const a = view.az * RAD, e = view.el * RAD, d = view.dist * Math.max(1, 1.15 / this.camera.aspect);
    this.camera.position.set(Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d); this.camera.up.set(0, 1, 0); this.camera.lookAt(0, 0, 0);
    this.camera.setViewOffset(this.W, this.H, -view.ox * this.W / 2, view.oy * this.H / 2, this.W, this.H);
    }
    this.camera.updateProjectionMatrix();
    this.sky.uniforms.at.value.set(place[0] - this.drift.x * 6, Math.max(DECK + 60, o.h) + this.camera.position.y, place[2] - this.drift.z * 6);
    this.camera.updateMatrixWorld(); this.renderer?.render(this.scene, this.camera);
  }

  // where the middle of the angle mark is on the screen, in pixels
  label() { const p = this.middle.clone().project(this.camera); return [(p.x * 0.5 + 0.5) * this.W, (-p.y * 0.5 + 0.5) * this.H]; }

  size(w, h) { this.W = w; this.H = h; this.renderer?.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
}
