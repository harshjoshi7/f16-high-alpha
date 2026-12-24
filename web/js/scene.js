// 3D view. The aircraft stays at the centre; the path of its wings trails behind it. Metres.
// X is forward, Y up and Z right for the aircraft; X is north, Y up and Z east for the world.
// The shape is a sketch with the right overall size (15 m long, 9.1 m span); only the surface angles come from the model.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';

const RAD = Math.PI / 180, TRAIL = 160;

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

export class FlightScene {
  constructor(canvas) {
    this.canvas = canvas;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    } catch { this.renderer = null; }                    // no WebGL: the page shows a note and keeps its figures
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 6000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.minDistance = 14;
    this.controls.maxDistance = 1500;
    this.controls.enablePan = false;
    canvas.style.touchAction = 'pan-y';                  // a finger moving up or down still scrolls the page
    this.controls.addEventListener('change', () => this.draw());
    this.controls.addEventListener('start', () => { this.moved = true; });
    this.scene.add(new THREE.HemisphereLight(0xeaf2f6, 0x56636b, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(30, 80, 40);
    this.scene.add(sun);
    this.buildAircraft();
    this.buildSurroundings();
    this.trail = [];
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }

  buildAircraft() {
    const mat = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide, ...more });
    const skin = mat(0x8d9aa3), moving = mat(0x5f6f7a), dark = mat(0x25303a), glass = mat(0x16202a, { roughness: 0.15 });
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
    add(loft([[6.3, 0.02, 0.38, 0.4], [5.7, 0.34, 0.3, 0.86], [4.9, 0.42, 0.3, 1.08], [3.9, 0.4, 0.3, 1.04], [2.6, 0.12, 0.4, 0.78]]), glass);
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
    this.scene.add(g);
  }

  buildSurroundings() {
    const line = (pts, color) => new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color }));
    const ring = [];
    for (let i = 0; i <= 90; i++) ring.push(new THREE.Vector3(13 * Math.cos(i * 4 * RAD), 0, 13 * Math.sin(i * 4 * RAD)));
    this.scene.add(line(ring, 0x8fbfcb));                                   // level circle, one mark every 30 degrees
    for (let i = 0; i < 12; i++) {
      const c = Math.cos(i * 30 * RAD), s = Math.sin(i * 30 * RAD), r = i ? 12.3 : 11;
      this.scene.add(line([new THREE.Vector3(r * c, 0, r * s), new THREE.Vector3(13 * c, 0, 13 * s)], 0x5a97a6));
    }
    const arrow = color => { const a = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 12, color, 1.1, 0.55); this.scene.add(a); return a; };
    this.going = arrow(0x1c4bb0);
    this.nose = arrow(0xc81e27);
    const geo = new THREE.BufferGeometry(), idx = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
    for (let i = 0; i < TRAIL - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    geo.setIndex(idx);
    this.ribbon = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x8fbfcb, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    this.ribbon.frustumCulled = false;
    this.scene.add(this.ribbon);
  }

  // Path of the wing tips up to the moment shown. samples: [{ o, place }], place in metres north, up and east of the start
  path(samples) {
    this.trail = samples.slice(-TRAIL).map(({ o, place }) => [place, new THREE.Vector3(0, 0, 4.57).applyQuaternion(this.attitude(o))]);
  }

  attitude(o) { const [w, x, y, z] = o.quat; return new THREE.Quaternion(x, -z, y, w); }

  show(o, place) {
    const q = this.attitude(o);
    this.aircraft.quaternion.copy(q);
    const set = (name, degrees) => { const s = this.surfaces[name]; s.mesh.quaternion.setFromAxisAngle(s.axis, degrees * RAD); };
    const flap = o.brake / 3;
    set('stabR', o.dh + o.dd); set('stabL', o.dh - o.dd);
    set('ailR', o.da + flap); set('ailL', -o.da + flap);
    set('lefR', -o.lef); set('lefL', -o.lef);
    set('rudder', -o.dr);
    for (const s of 'RL') { set('up' + s, -o.brake / 2); set('down' + s, o.brake / 2); }
    this.nose.setDirection(new THREE.Vector3(1, 0, 0).applyQuaternion(q));
    this.going.setDirection(new THREE.Vector3(o.vNed[0], -o.vNed[2], o.vNed[1]).normalize());
    const p = this.ribbon.geometry.attributes.position, n = this.trail.length;
    this.trail.forEach(([at, tip], i) => {
      const x = at[0] - place[0], y = at[1] - place[1], z = at[2] - place[2];
      p.setXYZ(2 * i, x - tip.x, y - tip.y, z - tip.z);
      p.setXYZ(2 * i + 1, x + tip.x, y + tip.y, z + tip.z);
    });
    p.needsUpdate = true;
    this.ribbon.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.draw();
  }

  home() {
    this.moved = false;
    const d = Math.max(1, 1.25 / this.camera.aspect) * 40;
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(-0.42 * d, 0.3 * d, 0.86 * d);
    this.controls.update();
    this.draw();
  }

  resize() {
    const box = this.canvas.parentElement, w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    this.renderer?.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.moved) this.home(); else this.draw();
  }

  draw() { this.renderer?.render(this.scene, this.camera); }
}
