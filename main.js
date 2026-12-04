import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ================= 調整できる値（?tune で右にパネル） ================= */
const T = {
  camTilt: 70,      // カメラの見下ろす角度（度）
  camZoom: 0.75,    // 引き具合（大きいほど遠い）
  sunAngle: 123,    // 日の差す向き（度）
  sunPower: 2.9,    // 日の強さ
  ambient: 0.5,     // まわりの明るさ（影の薄さ）
  liftHeight: 2.7,  // 調べるとき建物を持ち上げる高さ
  foot: 1.3,        // 建物の台座の幅（小さいほど道が広い）
  slim: 0.56,       // 塔の太さ（小さいほど細い）
  heliSize: 0.95,   // ヘリの大きさ
};
const TUNE_RANGE = {
  camTilt: [35, 85, 1], camZoom: [0.6, 1.5, 0.01], sunAngle: [0, 360, 1],
  sunPower: [0.5, 4, 0.05], ambient: [0.1, 1.5, 0.05], liftHeight: [1, 4, 0.05],
  foot: [0.9, 1.7, 0.02], slim: [0.4, 0.8, 0.01], heliSize: [0.6, 1.4, 0.05],
};
const TUNE_LABEL = {
  camTilt: '見下ろす角度', camZoom: '引き具合', sunAngle: '日の向き',
  sunPower: '日の強さ', ambient: 'まわりの明るさ', liftHeight: '持ち上げる高さ',
  foot: '建物の幅（道の広さ）', slim: '塔の太さ', heliSize: 'ヘリの大きさ',
};

/* ================= 盤の寸法 ================= */
const N = 5;            // 建物 5×5
const P = 2.0;          // 建物の間隔
let FOOT = T.foot;      // 建物の台座の幅（隙間は P - FOOT）
const HELI_Y = 3.7;     // ヘリの高さ
const ROUNDS = 11;
const BOARD_HALF = N * P / 2 + 0.35;
const HELI_COLORS = ['#2f6be8', '#f0862a', '#2ea352'];

const bPos = (i, j) => new THREE.Vector3((i - (N - 1) / 2) * P, 0, (j - (N - 1) / 2) * P);
const xPos = (a, b) => new THREE.Vector3((a - N / 2) * P, 0, (b - N / 2) * P);
const inB = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
const inX = (a, b) => a >= 0 && b >= 0 && a <= N && b <= N;
const colorWord = r => r === 1 ? '黄色' : r === 6 ? '赤' : '青';
const traceColor = r => r === 1 ? '#e8b400' : r === 6 ? '#e4453c' : '#4d78d8';

/* ================= 描画の土台 ================= */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// 描く必要がある時だけ描く（重さ対策の要）
let dirty = true;
const invalidate = () => { dirty = true; };

const scene = new THREE.Scene();
scene.background = new THREE.Color('#b9804b');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);

const hemi = new THREE.HemisphereLight('#fff6ea', '#b07a4a', T.ambient);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff1dc', T.sunPower);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -9; sun.shadow.camera.right = 9;
sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

function applyLight() {
  const r = THREE.MathUtils.degToRad(T.sunAngle);
  sun.position.set(Math.cos(r) * 14, 22, Math.sin(r) * 14);
  sun.intensity = T.sunPower;
  hemi.intensity = T.ambient;
  invalidate();
}

/* ================= 手描きの質感（canvas で作る） ================= */
function canvasTex(w, h, draw, { color = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
const rand = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// 木の卓
const woodTex = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#c98f57'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 7; k++) {
    const y = k * h / 7;
    g.fillStyle = `hsl(28, ${45 + rand() * 10}%, ${60 + rand() * 6}%)`;
    g.globalAlpha = .35; g.fillRect(0, y, w, h / 7); g.globalAlpha = 1;
    g.fillStyle = 'rgba(90,50,20,.35)'; g.fillRect(0, y, w, 3);
  }
  for (let n = 0; n < 420; n++) {
    const y0 = rand() * h, amp = 2 + rand() * 6, f = 0.004 + rand() * 0.01, ph = rand() * 6;
    g.strokeStyle = `rgba(${105 + rand() * 40},${58 + rand() * 30},28,${0.08 + rand() * 0.16})`;
    g.lineWidth = 0.6 + rand() * 1.6;
    g.beginPath();
    for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1) * amp * .3);
    g.stroke();
  }
});
woodTex.repeat.set(5, 5);
const table = new THREE.Mesh(new THREE.PlaneGeometry(90, 90),
  new THREE.MeshStandardMaterial({ map: woodTex, roughness: .6, envMapIntensity: .35 }));
table.rotation.x = -Math.PI / 2; table.position.y = -0.18; table.receiveShadow = true;
scene.add(table);

// 盤
const drawBoard = (g, w) => {
  const s = w / (BOARD_HALF * 2), X = v => (v + BOARD_HALF) * s;
  g.fillStyle = '#c9c4bb'; g.fillRect(0, 0, w, w);
  const tile = 0.5 * s;
  for (let y = 0; y < w; y += tile) for (let x = 0; x < w; x += tile) {
    g.fillStyle = `hsl(36, 10%, ${80 + rand() * 4}%)`; g.fillRect(x + 1.5, y + 1.5, tile - 3, tile - 3);
  }
  for (let n = 0; n < 50000; n++) { g.fillStyle = `rgba(90,80,70,${rand() * .07})`; g.fillRect(rand() * w, rand() * w, 2, 2); }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const c = bPos(i, j), half = (FOOT / 2 + 0.06) * s;
    g.fillStyle = '#9c968c'; roundRect(g, X(c.x) - half, X(c.z) - half, half * 2, half * 2, 12); g.fill();
  }
};
let boardTex = canvasTex(2048, 2048, drawBoard);
const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: .85, envMapIntensity: .35 });
const frameMat = new THREE.MeshStandardMaterial({ color: '#7d828d', roughness: .55, envMapIntensity: .5 });
const board = new THREE.Mesh(new RoundedBoxGeometry(BOARD_HALF * 2 + 0.5, 0.2, BOARD_HALF * 2 + 0.5, 4, 0.08), frameMat);
board.position.y = -0.1; board.receiveShadow = true; board.castShadow = true;
scene.add(board);
const boardTop = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_HALF * 2, BOARD_HALF * 2), boardMat);
boardTop.rotation.x = -Math.PI / 2; boardTop.position.y = 0.002; boardTop.receiveShadow = true;
scene.add(boardTop);

/* ================= 建物（細めの塔・隙間は狭く） ================= */
const windowBump = canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#8a8a8a';
  for (let y = 40; y < h - 30; y += 46) for (let x = 40; x < w - 36; x += 60) g.fillRect(x, y, 24, 22);
}, { color: false });

const BLUE = new THREE.Color('#1d47c9');
const plasticMat = color => new THREE.MeshStandardMaterial({ color, roughness: .42, metalness: 0, envMapIntensity: .55 });

const buildings = [];
const buildingRoot = new THREE.Group(); scene.add(buildingRoot);
const geoCache = {};
const cached = (key, make) => geoCache[key] || (geoCache[key] = make());

function makeBuilding(i, j, rng) {
  const g = new THREE.Group();
  const mat = plasticMat(BLUE.clone().offsetHSL(0, 0, (rng() - .5) * .04));
  const towerMat = mat.clone(); towerMat.bumpMap = windowBump; towerMat.bumpScale = 0.5;
  const mats = [mat, towerMat];
  const hStep = Math.floor(rng() * 4);            // 高さは 4 段階
  const h = 2.0 + hStep * 0.25;
  const base = new THREE.Mesh(cached('base', () => new RoundedBoxGeometry(FOOT, 0.16, FOOT, 3, 0.05)), mat);
  base.position.y = 0.08;
  const rb = FOOT / 2 * Math.SQRT2 * T.slim, rt = rb * 0.8;   // 細い塔
  const tower = new THREE.Mesh(cached('tw' + hStep, () => { const tg = new THREE.CylinderGeometry(rt, rb, h, 4, 1); tg.rotateY(Math.PI / 4); return tg; }), [towerMat, mat, mat]);
  tower.position.y = 0.16 + h / 2;
  const topW = rt * Math.SQRT2 * 0.82;
  const cap = new THREE.Mesh(cached('cap', () => new RoundedBoxGeometry(topW, 0.14, topW, 3, 0.04)), mat);
  cap.position.y = 0.16 + h + 0.05;
  g.add(base, tower, cap);
  const kind = Math.floor(rng() * 3), extras = [];
  if (kind === 1) {
    const box = new THREE.Mesh(cached('box', () => new RoundedBoxGeometry(topW * .45, 0.18, topW * .35, 2, 0.04)), mat);
    box.position.set(topW * .12, 0.16 + h + 0.2, -topW * .12); g.add(box); extras.push(box);
  } else if (kind === 2) {
    const ant = new THREE.Mesh(cached('ant', () => new THREE.CylinderGeometry(0.025, 0.035, 0.5, 8)), mat);
    ant.position.y = 0.16 + h + 0.35; g.add(ant); extras.push(ant);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.building = { i, j }; } });
  g.position.copy(bPos(i, j));
  g.rotation.y = rng() < .5 ? 0 : Math.PI / 2;
  return { group: g, mats, i, j, lift: 0, dx: 0, roofY: 0.16 + h + 0.12, roofR: topW / 2, extras };
}

function buildCity(seed) {
  buildings.forEach(b => buildingRoot.remove(b.group));
  buildings.length = 0;
  let s = seed;
  const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const b = makeBuilding(i, j, rng); buildings.push(b); buildingRoot.add(b.group);
  }
  invalidate();
}
const bAt = (i, j) => buildings[j * N + i];

/* ================= ヘリ（3 台） ================= */
const darkMat = new THREE.MeshStandardMaterial({ color: '#283246', roughness: .5 });
const glassMat = new THREE.MeshStandardMaterial({ color: '#cfe6ff', roughness: .08, metalness: .1, envMapIntensity: 1.2 });
function makeHeli(color) {
  const mat = plasticMat(color);
  const heli = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 18), mat); body.scale.set(1.25, 0.9, 0.95);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
  glass.rotation.z = Math.PI / 2.3; glass.position.set(-0.2, 0.04, 0); glass.scale.set(1, 1.15, 1.05);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 0.85, 10), mat);
  tail.rotation.z = Math.PI / 2; tail.position.set(0.68, 0.05, 0);
  const fin = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.3, 0.04, 2, 0.02), mat); fin.position.set(1.08, 0.16, 0);
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.02), darkMat); tailRotor.position.set(1.1, 0.16, 0.05);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), darkMat); mast.position.y = 0.36;
  const rotor = new THREE.Group(); rotor.position.y = 0.45;
  for (let k = 0; k < 2; k++) {
    const blade = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.025, 0.09, 2, 0.01), darkMat);
    blade.rotation.y = k * Math.PI / 2 + 0.4; rotor.add(blade);
  }
  rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), darkMat));
  for (const z of [-0.2, 0.2]) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), darkMat);
    sk.rotation.z = Math.PI / 2; sk.position.set(0, -0.4, z); heli.add(sk);
    for (const x of [-0.18, 0.18]) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6), darkMat);
      st.position.set(x, -0.32, z * 0.9); heli.add(st);
    }
  }
  heli.add(body, glass, tail, fin, tailRotor, mast, rotor);
  heli.traverse(o => { if (o.isMesh) o.castShadow = true; });
  heli.scale.setScalar(T.heliSize);
  // 光の筋と地面の輪
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .6), transparent: true, opacity: .2, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const spot = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.46, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .75, depthWrite: false }));
  spot.rotation.x = -Math.PI / 2;
  scene.add(heli, beam, spot);
  return { obj: heli, rotor, tailRotor, beam, spot, mat, color, a: 0, b: 0, target: new THREE.Vector3(), used: false, spin: 0 };
}
const helis = HELI_COLORS.map(makeHeli);

/* ================= 車と足跡 ================= */
const car = new THREE.Group();
{
  const red = new THREE.MeshStandardMaterial({ color: '#e4453c', roughness: .3, envMapIntensity: .8 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.2, 0.42, 4, 0.08), red); body.position.y = 0.17;
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.18, 0.38, 4, 0.07), red); cabin.position.set(-0.04, 0.33, 0);
  const win = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.12, 0.39, 3, 0.05), glassMat); win.position.set(-0.04, 0.34, 0);
  car.add(body, cabin, win);
  for (const x of [-0.24, 0.24]) for (const z of [-0.2, 0.2]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.07, 14), darkMat);
    w.rotation.x = Math.PI / 2; w.position.set(x, 0.09, z); car.add(w);
  }
  car.traverse(o => { if (o.isMesh) o.castShadow = true; });
  car.scale.setScalar(1.15);
}
scene.add(car);
const CAR_TRAY = new THREE.Vector3(); // 画面の向きで場所を変える（fit で決める）

// 足跡のコマ（数字のない、ただのコイン。1 回目は黄・6 回目は赤・ほかは青）
const traceFaceCache = {};
function traceFace(r) {
  const c = traceColor(r);
  if (traceFaceCache[c]) return traceFaceCache[c];
  const t = canvasTex(256, 256, (g, w) => {
    const base = new THREE.Color(c);
    g.fillStyle = c; g.fillRect(0, 0, w, w);
    // ふちの盛り上がりと、面のわずかな光り
    g.strokeStyle = '#' + base.clone().multiplyScalar(.78).getHexString(); g.lineWidth = 14;
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 22, 0, Math.PI * 2); g.stroke();
    const grd = g.createRadialGradient(w * .38, w * .34, 4, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,.28)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
  });
  return (traceFaceCache[c] = t);
}
const traceGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.07, 36);
function makeTrace(r) {
  const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(traceColor(r)).multiplyScalar(.8), roughness: .5 });
  const top = new THREE.MeshStandardMaterial({ map: traceFace(r), roughness: .45 });
  const m = new THREE.Mesh(traceGeo, [side, top, side]);
  m.castShadow = true; m.receiveShadow = true; m.userData.round = r;
  return m;
}
const traceRoot = new THREE.Group(); scene.add(traceRoot);

/* ================= 光る目印 ================= */
const moveRings = [];
for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) {
  const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 36), new THREE.MeshBasicMaterial({ color: '#4a8cff', transparent: true, opacity: .9, depthWrite: false }));
  r.rotation.x = -Math.PI / 2; r.position.copy(xPos(a, b)).setY(0.014);
  r.visible = false; scene.add(r); moveRings.push(r);
}
const ringAt = (a, b) => moveRings[b * (N + 1) + a];
const frames = [];
function frameGeo() {
  const o = FOOT / 2 + 0.17, inr = FOOT / 2 + 0.08, sh = new THREE.Shape();
  const rr = (s, h, r) => { s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h); };
  rr(sh, o, 0.14); const hole = new THREE.Path(); rr(hole, inr, 0.1); sh.holes.push(hole);
  return new THREE.ShapeGeometry(sh, 6);
}
{
  const fg = frameGeo();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const f = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: '#4a8cff', transparent: true, opacity: .9, depthWrite: false }));
    f.rotation.x = -Math.PI / 2; f.position.copy(bPos(i, j)).setY(0.016); f.visible = false;
    scene.add(f); frames.push(f);
  }
}
const frameAt = (i, j) => frames[j * N + i];

/* ================= 小さな音（コトッ） ================= */
let actx;
function tock(vol = .5, pitch = 1) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(320 * pitch, t); o.frequency.exponentialRampToValueAtTime(140 * pitch, t + .08);
    g.gain.setValueAtTime(vol * .5, t); g.gain.exponentialRampToValueAtTime(0.001, t + .14);
    const len = actx.sampleRate * .05, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
    for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 4);
    const n = actx.createBufferSource(), nf = actx.createBiquadFilter(), ng = actx.createGain();
    n.buffer = buf; nf.type = 'bandpass'; nf.frequency.value = 1800 * pitch; ng.gain.value = vol * .35;
    o.connect(g).connect(actx.destination); n.connect(nf).connect(ng).connect(actx.destination);
    o.start(t); o.stop(t + .16); n.start(t);
  } catch (e) {}
}

/* ================= 動きの小道具 ================= */
const tweens = [];
const ease = { out: k => 1 - Math.pow(1 - k, 3), inOut: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
  back: k => { const c = 1.5; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); } };
const tween = (dur, fn, e = ease.inOut) => new Promise(res => tweens.push({ t0: performance.now(), dur, fn, e, res }));
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ================= ゲームの状態 ================= */
const S = {
  phase: 'title',     // title | setup | thief | police | busy | over
  round: 1,
  car: null,          // {i,j} 今隠れている建物
  pending: null,      // 泥棒が置こうとしている建物
  traces: {},         // "i,j" -> ラウンド番号
  found: {},          // 警察が見つけた足跡 "i,j" -> ラウンド番号
  sel: 0,             // 選んでいるヘリ
  seed: 1,
};
const key = (i, j) => i + ',' + j;
const $ = id => document.getElementById(id);
const hint = t => { $('hint').innerHTML = t; $('hint').style.visibility = t ? 'visible' : 'hidden'; };

function setActive(who) {
  $('pillPolice').classList.toggle('active', who === 'police');
  $('pillThief').classList.toggle('active', who === 'thief');
}
function drawHud() {
  $('roundNo').textContent = S.round;
  $('track').innerHTML = Array.from({ length: ROUNDS }, (_, k) => {
    const r = k + 1, c = r === 1 ? 'y' : r === 6 ? 'r' : 'b';
    const cls = [c, r < S.round ? 'done' : '', r === S.round && S.phase !== 'title' ? 'now' : ''].join(' '); // 見つけた足跡が何番目かは出さない
    return `<i class="${cls}">${r}</i>`;
  }).join('');
  $('heliDots').innerHTML = helis.map(h => `<i style="background:${h.color}" class="${h.used && S.phase === 'police' ? 'used' : ''}"></i>`).join('');
}

function curtain({ kick, title, text, btn, dark = false }) {
  return new Promise(res => {
    $('curKick').textContent = kick; $('curTitle').textContent = title;
    $('curText').innerHTML = text; $('curBtn').textContent = btn;
    $('curtain').classList.toggle('dark', dark);
    $('curtain').hidden = false;
    $('curBtn').onclick = () => { $('curtain').hidden = true; tock(.3, 1.3); res(); };
  });
}
// 右下の「次へ」ボタン。押されるまで待つ（自分たちのペースで進める）
function nextStep(label, red = false) {
  return new Promise(res => {
    const b = $('btnNext');
    b.textContent = label; b.classList.toggle('red', red); b.hidden = false;
    b.onclick = () => { b.hidden = true; tock(.3, 1.3); res(); };
  });
}
async function banner(title, sub = '', ms = 1500) {
  const el = document.createElement('div'); el.className = 'banner';
  el.innerHTML = title + (sub ? `<small>${sub}</small>` : '');
  document.body.appendChild(el);
  await wait(ms);
  el.style.transition = 'opacity .5s'; el.style.opacity = '0';
  await wait(500); el.remove();
}

function ghostBuildings(on) {
  buildings.forEach(b => {
    b.mats.forEach(m => { m.transparent = on; m.opacity = on ? 0.16 : 1; m.depthWrite = !on; m.needsUpdate = true; });
    b.group.traverse(o => { if (o.isMesh) o.castShadow = !on; });
  });
  // 泥棒の番は、足跡と車を透けた建物の手前に描いて色がくすまないようにする
  traceRoot.children.forEach(t => { t.renderOrder = on ? 10 : 0; t.material.forEach(m => { m.depthTest = !on; m.transparent = on; m.needsUpdate = true; }); });
  car.traverse(o => { if (o.isMesh) { o.renderOrder = on ? 11 : 0; o.material.transparent = on; o.material.needsUpdate = true; } });
  invalidate();
}
async function fadeBuildings(to) { // 透けた建物をゆっくり戻す（余韻）
  buildings.forEach(b => b.mats.forEach(m => { m.transparent = true; m.needsUpdate = true; }));
  const from = buildings[0].mats[0].opacity;
  await tween(700, k => buildings.forEach(b => b.mats.forEach(m => { m.opacity = from + (to - from) * k; })), ease.inOut);
  ghostBuildings(to < 0.5);
}
function clearMarks() { moveRings.forEach(r => r.visible = false); frames.forEach(f => f.visible = false); invalidate(); }

/* ---------- ヘリ ---------- */
function setHeli(h, a, b, instant = false) {
  h.a = a; h.b = b; h.target.copy(xPos(a, b)).setY(HELI_Y);
  if (instant) h.obj.position.copy(h.target);
  invalidate();
}
const heliAtX = (a, b, except) => helis.find(h => h !== except && h.a === a && h.b === b);
function heliMoves(h) {
  return [[h.a + 1, h.b], [h.a - 1, h.b], [h.a, h.b + 1], [h.a, h.b - 1]].filter(([x, y]) => inX(x, y) && !heliAtX(x, y, h));
}
function heliScans(h) {
  return [[h.a - 1, h.b - 1], [h.a, h.b - 1], [h.a - 1, h.b], [h.a, h.b]].filter(([x, y]) => inB(x, y));
}
function showPoliceMarks() {
  clearMarks();
  const h = helis[S.sel];
  if (!h || h.used) return;
  heliMoves(h).forEach(([a, b]) => { const r = ringAt(a, b); r.visible = true; r.material.color.set(h.color); });
  heliScans(h).forEach(([i, j]) => { const f = frameAt(i, j); f.visible = true; f.material.color.set(h.color); });
  helis.forEach(x => { x.spot.material.opacity = x === h ? .9 : x.used ? .2 : .5; x.beam.material.opacity = x === h ? .26 : x.used ? .05 : .12; });
  invalidate();
}
function showSetupMarks() {
  clearMarks();
  for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) {
    if (heliAtX(a, b)) continue;
    const r = ringAt(a, b); r.visible = true; r.material.color.set('#8fb4ff');
  }
}

/* ---------- 車 ---------- */
function thiefChoices() {
  if (S.round === 1 || !S.car) return buildings.map(b => [b.i, b.j]).filter(([i, j]) => !S.traces[key(i, j)]);
  const { i, j } = S.car;
  return [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]].filter(([x, y]) => inB(x, y) && !S.traces[key(x, y)]);
}
function showCarMarks() {
  clearMarks();
  thiefChoices().forEach(([i, j]) => { const f = frameAt(i, j); f.visible = true; f.material.color.set('#ff5a4e'); });
}
function placeTrace(i, j, r) {
  const t = makeTrace(r); t.position.copy(bPos(i, j)).setY(0.05);
  t.userData.cell = key(i, j);
  if (S.phase === 'thief' || S.phase === 'busy') { t.renderOrder = 10; t.material.forEach(m => { m.depthTest = false; m.transparent = true; }); }
  traceRoot.add(t); invalidate();
  return t;
}
const traceMeshAt = (i, j) => traceRoot.children.find(t => t.userData.cell === key(i, j));

/* ---------- 流れ ---------- */
async function newGame() {
  S.seed = Math.floor(Math.random() * 1e6) + 1;
  buildCity(S.seed);
  traceRoot.clear();
  Object.assign(S, { round: 1, car: null, pending: null, traces: {}, found: {}, sel: 0 });
  [[1, 1], [4, 2], [2, 4]].forEach(([a, b], k) => { setHeli(helis[k], a, b, true); helis[k].used = false; });
  car.visible = false; car.position.copy(CAR_TRAY);
  ghostBuildings(false);
  // 警察がヘリを置く
  S.phase = 'setup'; setActive('police'); drawHud();
  showSetupMarks();
  hint('<b style="color:#2f6be8">警察</b>：3 台のヘリを好きな交差点へドラッグして置く');
  $('btnReady').hidden = false;
}
$('btnReady').onclick = async () => {
  $('btnReady').hidden = true; clearMarks(); S.phase = 'busy';
  tock(.3, 1.3); setActive(null); drawHud();
  thiefTurn();
};

async function thiefTurn() {
  S.phase = 'busy'; drawHud(); hint('');
  await curtain({ kick: `ラウンド ${S.round}`, title: '泥棒の人に渡してください', text: '警察の人は目をとじてください。<br>渡したら、泥棒の人がボタンを押します。', btn: '泥棒です、はじめる', dark: true });
  if (S.round > 1 && thiefChoices().length === 0) { gameOver('police', 'trapped'); return; }
  S.phase = 'thief'; S.pending = null; setActive('thief');
  ghostBuildings(true);
  car.visible = true;
  car.position.copy(S.car ? bPos(S.car.i, S.car.j) : CAR_TRAY);
  showCarMarks();
  const col = traceColor(S.round), word = S.round === 1 ? '黄色' : S.round === 6 ? '赤' : '青';
  hint(S.round === 1
    ? `<b style="color:#e4453c">泥棒</b>：盤の外の車を、隠れる建物までドラッグ（<b style="color:${col}">${word}の足跡</b>を置く）`
    : `<b style="color:#e4453c">泥棒</b>：車をとなりの建物へ（<b style="color:${col}">${word}の足跡</b>を置く）`);
  $('btnHide').hidden = true;
}

async function commitThief() {
  if (!S.pending) return;
  $('btnHide').hidden = true; clearMarks(); S.phase = 'busy';
  const { i, j } = S.pending;
  S.car = { i, j }; S.traces[key(i, j)] = S.round; S.pending = null;
  // 足跡を置いて、車をその上に乗せる
  const t = placeTrace(i, j, S.round);
  t.position.y = 0.6;
  await tween(320, k => { t.position.y = 0.6 - 0.55 * k; car.position.y = 0.07 * k; }, ease.out);
  tock(.4, 1.2);
  hint('隠れました');
  await wait(600);
  // 余韻：建物がゆっくり戻る
  await fadeBuildings(1);
  car.visible = false; invalidate();
  setActive(null);
  hint('');
  await curtain({ kick: `ラウンド ${S.round}`, title: '警察の人に渡してください', text: '泥棒は隠れました。<br>渡したら、警察の人がボタンを押します。', btn: '警察です、はじめる', dark: true });
  policeTurn();
}

function policeTurn() {
  S.phase = 'police'; setActive('police');
  helis.forEach(h => h.used = false);
  S.sel = 0; drawHud(); showPoliceMarks();
  policeHint();
}
function policeHint() {
  const left = helis.filter(h => !h.used).length;
  const h = helis[S.sel];
  hint(`<b style="color:${h.color}">●</b> のヘリ：交差点へドラッグ か 枠の建物をドラッグして調べる <span style="color:#7a8497">（あと ${left} 台）</span>`);
}
function nextHeli() {
  const idx = [1, 2, 0].map(d => (S.sel + d) % 3).find(k => !helis[k].used);
  if (idx === undefined) return false;
  S.sel = idx; drawHud(); showPoliceMarks(); policeHint();
  return true;
}
async function heliDone() {
  helis[S.sel].used = true; drawHud();
  if (!nextHeli()) await endPoliceRound();
  else S.phase = 'police';
}

// 建物を指で持ち上げて離したあとの結果
async function finishLift(h, b) {
  S.phase = 'busy'; clearMarks();
  const { i, j } = b;
  const hasCar = S.car && S.car.i === i && S.car.j === j;
  const tr = traceMeshAt(i, j);
  const L = b.lift;
  if (hasCar) {
    await tween(300, k => { b.lift = L + (1 - L) * k; }, ease.out);
    await wait(400); gameOver('police', 'found'); return;
  }
  if (tr && !S.found[key(i, j)]) {
    const r = S.traces[key(i, j)];
    S.found[key(i, j)] = r; drawHud();
    hint(`<b style="color:${traceColor(r)}">${colorWord(r)}の足跡</b>を見つけた！ 屋上に置きます`);
    // 屋上の飾りを外し、足跡を屋上に収まる大きさにして置く
    const sc = Math.min(1, (b.roofR * 0.92) / 0.42);
    const from = tr.position.clone(), topY = b.roofY + 0.035 * sc;
    await tween(420, k => {
      b.lift = L * (1 - k);
      tr.position.set(from.x, from.y + (topY + 0.9 - from.y) * k, from.z);
      tr.scale.setScalar(1 + (sc - 1) * k);
    }, ease.back);
    b.extras.forEach(x => x.visible = false);
    tock(.55, .8);
    await tween(260, k => { tr.position.y = topY + 0.9 - 0.9 * k; }, ease.out);
    b.group.attach(tr); // 以後、建物といっしょに動く
    tock(.35, 1.3);
    await wait(400);
  } else {
    await tween(380, k => { b.lift = L * (1 - k); }, ease.back);
    tock(.6, .8);
    await wait(250);
  }
  await heliDone();
}

async function moveHeli(h, a, b) {
  S.phase = 'busy'; clearMarks();
  setHeli(h, a, b);
  await wait(700);
  await heliDone();
}

async function endPoliceRound() {
  S.phase = 'busy'; clearMarks(); hint('');
  helis.forEach(x => { x.spot.material.opacity = .5; x.beam.material.opacity = .12; });
  await wait(600);
  if (S.round >= ROUNDS) { gameOver('thief', 'escaped'); return; }
  setActive(null);
  hint(`ラウンド ${S.round} の警察の番がおわりました（のこり ${ROUNDS - S.round} ラウンド）`);
  await nextStep('警察の番を終える ▶');
  S.round++; drawHud();
  thiefTurn();
}

const routeRoot = new THREE.Group(); scene.add(routeRoot);
async function gameOver(winner, why) {
  S.phase = 'over'; clearMarks(); setActive(winner); hint('');
  helis.forEach(x => { x.spot.material.opacity = .35; x.beam.material.opacity = .06; });
  if (why === 'found') await banner('見つけた！', `ラウンド ${S.round}`, 1400);
  else if (why === 'trapped') await banner('泥棒は動けない！', 'まわりがすべて足跡', 1500);
  else await banner('逃げ切った！', `${ROUNDS} ラウンド`, 1400);
  // 建物を透かし、足跡と車をぜんぶ見せて、通った道すじを順にたどる
  buildings.forEach(b => b.lift = 0);
  await fadeBuildings(0.16);
  ghostBuildings(true);
  if (S.car) { car.visible = true; car.position.copy(bPos(S.car.i, S.car.j)).setY(0.07); }
  const route = Object.entries(S.traces).sort((a, b) => a[1] - b[1]).map(([k]) => k.split(',').map(Number));
  showResultPanel(winner, why, route.length);
  await drawRoute(route);
  await nextStep('もう一度あそぶ ▶');
  $('result').hidden = true;
  routeRoot.clear();
  newGame();
}
function showResultPanel(winner, why, n) {
  const el = $('result');
  const reason = why === 'found' ? `ラウンド ${S.round} で車を見つけました` : why === 'trapped' ? '泥棒の行き場がなくなりました' : `${ROUNDS} ラウンド逃げ切りました`;
  const dots = Array.from({ length: n }, (_, k) => `<i style="background:${traceColor(k + 1)}"></i>`).join('<span>›</span>');
  el.innerHTML = `<div class="kick">けっか</div><h2>${winner === 'police' ? '警察の勝ち！' : '泥棒の勝ち！'}</h2>
    <p>${reason}</p><div class="kick">泥棒の通った道</div><div class="route">${dots || '—'}</div>
    <p class="m">見つけた足跡：${Object.keys(S.found).length} 個</p>`;
  el.hidden = false;
}
async function drawRoute(route) {
  routeRoot.clear();
  const mat = new THREE.MeshBasicMaterial({ color: '#e4453c', transparent: true, depthTest: false });
  const Y = 0.3;
  for (let k = 0; k < route.length; k++) {
    const [i, j] = route[k], p = bPos(i, j).setY(Y);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), mat);
    dot.rotation.x = -Math.PI / 2; dot.position.copy(p); dot.renderOrder = 20; routeRoot.add(dot);
    if (k > 0) {
      const q = bPos(route[k - 1][0], route[k - 1][1]).setY(Y);
      const len = q.distanceTo(p), seg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.01, 1), mat);
      seg.renderOrder = 20; routeRoot.add(seg);
      const dir = p.clone().sub(q).normalize();
      seg.rotation.y = Math.atan2(dir.x, dir.z);
      await tween(260, u => { seg.scale.z = len * u; seg.position.copy(q).addScaledVector(dir, len * u / 2); invalidate(); }, ease.inOut);
      // 向きの矢じり
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 3), mat);
      head.rotation.set(Math.PI / 2, 0, 0); head.rotation.order = 'YXZ'; head.rotation.y = Math.atan2(dir.x, dir.z);
      head.position.copy(q).addScaledVector(dir, len * 0.55); head.renderOrder = 21; routeRoot.add(head);
    }
    tock(.25, 1 + k * 0.05);
    invalidate();
  }
}

/* ================= 指・マウスの操作 ================= */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag = null;

function setRay(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
function planeHit(y) {
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
}
function screenDist(v, e) {
  const r = canvas.getBoundingClientRect(), q = v.clone().project(camera);
  return Math.hypot((q.x + 1) / 2 * r.width + r.left - e.clientX, (1 - q.y) / 2 * r.height + r.top - e.clientY);
}
const clampB = v => THREE.MathUtils.clamp(v, -BOARD_HALF, BOARD_HALF);
// ヘリは「指がヘリの上にある」時だけつかむ。少し外れたら下の建物を優先する
function nearestHeli(e, onlyFree) {
  const list = helis.filter(h => !(onlyFree && h.used));
  const hit = ray.intersectObjects(list.map(h => h.obj), true)[0];
  if (hit) { const h = list.find(x => { let o = hit.object; while (o) { if (o === x.obj) return true; o = o.parent; } return false; }); if (h) return helis.indexOf(h); }
  let best = null, bd = 34 * T.heliSize;
  list.forEach(h => { const d = screenDist(h.obj.position, e); if (d < bd) { bd = d; best = helis.indexOf(h); } });
  return best;
}
// 建物の中心を通り、カメラに向いた縦の面と、指の線との交点
function liftPlaneHit(b) {
  const c = bPos(b.i, b.j), n = new THREE.Vector3(0, 0, 1);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, c), p) ? p : null;
}
function buildingUnder(e) {
  const hits = ray.intersectObjects(buildingRoot.children, true);
  if (hits.length) return hits[0].object.userData.building;
  const pg = planeHit(0);
  if (!pg) return null;
  for (const b of buildings) if (bPos(b.i, b.j).distanceTo(pg) < FOOT * .6) return { i: b.i, j: b.j };
  return null;
}

canvas.addEventListener('pointerdown', e => {
  if (drag) return;
  setRay(e);
  if (S.phase === 'setup' || S.phase === 'police') {
    const k = nearestHeli(e, S.phase === 'police');
    if (k !== null) {
      if (S.phase === 'police' && k !== S.sel) { S.sel = k; showPoliceMarks(); policeHint(); }
      drag = { kind: 'heli', k, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId); tock(.2, 1.4); return;
    }
    if (S.phase === 'police') {
      const hitB = buildingUnder(e);
      if (hitB) {
        const cand = [S.sel, 0, 1, 2].map(k => helis[k]).find(h => !h.used && heliScans(h).some(([i, j]) => i === hitB.i && j === hitB.j));
        if (!cand) { hint('ヘリのまわりの、枠の付いた建物だけ調べられます'); return; }
        if (helis.indexOf(cand) !== S.sel) { S.sel = helis.indexOf(cand); showPoliceMarks(); policeHint(); }
        const bb = bAt(hitB.i, hitB.j), g0 = liftPlaneHit(bb);
        drag = { kind: 'lift', h: cand, b: bb, y0: e.clientY, g0, lift0: bb.lift, dx0: bb.dx, revealed: false };
        canvas.setPointerCapture(e.pointerId); tock(.2, 1.1);
      }
    }
  } else if (S.phase === 'thief') {
    if (screenDist(car.position, e) < 60) {
      drag = { kind: 'car' };
      canvas.setPointerCapture(e.pointerId); tock(.2, 1.5);
    }
  }
});

canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  if (drag.kind === 'lift') {
    // 建物が指にぴったりついてくる（つかんだ点が指の下に来るように動かす）
    setRay(e);
    const b = drag.b, g = liftPlaneHit(b);
    if (!g || !drag.g0) return;
    const y = THREE.MathUtils.clamp(drag.lift0 * T.liftHeight + (g.y - drag.g0.y), 0, 5);
    b.lift = y / T.liftHeight;
    b.dx = THREE.MathUtils.clamp(drag.dx0 + (g.x - drag.g0.x), -2.5, 2.5);
    // 横へずらした時も、となりの建物に当たらないよう少し浮かせる
    b.lift = Math.max(b.lift, Math.min(Math.abs(b.dx) * 0.35, 0.4));
    const k = b.lift; invalidate();
    // 上へ持ち上げても、横へずらしても、下が見えたら「見た」ことにする
    if (!drag.revealed && (k > 0.45 || Math.abs(b.dx) > FOOT * 0.75)) {
      drag.revealed = true; tock(.45, .9);
      const hasCar = S.car && S.car.i === b.i && S.car.j === b.j;
      car.visible = !!hasCar;
      if (hasCar) car.position.copy(bPos(b.i, b.j)).setY(0.07);
      const r = S.traces[key(b.i, b.j)];
      hint(hasCar ? '<b style="color:#e4453c">車がいた！</b> 離すと確定' : r && !S.found[key(b.i, b.j)] ? `<b style="color:${traceColor(r)}">${colorWord(r)}の足跡</b>がある！ 離すと屋上へ` : 'ここには何もない… 離すと戻る');
    }
    return;
  }
  setRay(e);
  const p = planeHit(0);
  if (!p) return;
  if (drag.kind === 'heli') {
    helis[drag.k].target.set(clampB(p.x), HELI_Y + 0.35, clampB(p.z)); invalidate();
  } else if (drag.kind === 'car') {
    drag.pos = new THREE.Vector3(p.x, 0.45, p.z); invalidate();
  }
});

canvas.addEventListener('pointerup', e => {
  if (!drag) return;
  const d = drag; drag = null;
  setRay(e);
  const pg = planeHit(0);
  if (d.kind === 'lift') {
    const dx = d.b.dx;
    tween(380, k => { d.b.dx = dx * (1 - k); }, ease.out);
    if (d.revealed) { finishLift(d.h, d.b); return; }
    // 中を見るほど持ち上げなかった → 自動で元の位置に戻るだけ（回数は使わない）
    const L = d.b.lift;
    tween(300, k => { d.b.lift = L * (1 - k); }, ease.back).then(() => { if (L > 0.05) tock(.4, .8); });
    if (Math.abs(e.clientY - d.y0) < 8) hint('建物は<b>上か横へドラッグ</b>して中を見ます');
    return;
  }
  if (d.kind === 'heli') {
    const h = helis[d.k];
    const p = pg || h.target;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12;
    if (S.phase === 'setup') {
      let best = null, bd = P * 0.6;
      for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) {
        if (heliAtX(a, b, h)) continue;
        const dd = xPos(a, b).distanceTo(new THREE.Vector3(p.x, 0, p.z));
        if (dd < bd) { bd = dd; best = [a, b]; }
      }
      if (best && moved) { setHeli(h, best[0], best[1]); tock(.5, 1); }
      else setHeli(h, h.a, h.b);
      showSetupMarks();
      return;
    }
    if (!moved) { setHeli(h, h.a, h.b); return; } // タップは選ぶだけ
    const best = heliMoves(h).map(([a, b]) => ({ a, b, dist: xPos(a, b).distanceTo(new THREE.Vector3(p.x, 0, p.z)) })).sort((x, y) => x.dist - y.dist)[0];
    if (best && best.dist < P * 0.55) { tock(.5, 1); moveHeli(h, best.a, best.b); }
    else setHeli(h, h.a, h.b);
    return;
  }
  if (d.kind === 'car') {
    const p = pg || d.pos || car.position;
    const best = thiefChoices().map(([i, j]) => ({ i, j, dist: bPos(i, j).distanceTo(new THREE.Vector3(p.x, 0, p.z)) })).sort((x, y) => x.dist - y.dist)[0];
    const from = car.position.clone();
    if (best && best.dist < P * 0.6) {
      tock(.55, 1.1);
      S.pending = { i: best.i, j: best.j };
      carAnim = { from, to: bPos(best.i, best.j), t0: performance.now() };
      $('btnHide').hidden = false;
      hint('これでよければ「これで隠す」。別の建物へ動かし直してもよい');
    } else {
      const back = S.pending ? bPos(S.pending.i, S.pending.j) : S.car ? bPos(S.car.i, S.car.j) : CAR_TRAY.clone();
      carAnim = { from, to: back, t0: performance.now() };
    }
    invalidate();
  }
});
let carAnim = null;

$('btnHide').onclick = () => commitThief();
$('btnRules').onclick = () => { $('rules').hidden = false; };
$('rulesClose').onclick = () => { $('rules').hidden = true; };

/* ================= 画面の大きさに合わせる ================= */
function fit() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 横長なら盤の右横、縦長なら盤の手前に車を置く
  if (w > h) CAR_TRAY.set(BOARD_HALF + 1.0, 0, 0.5); else CAR_TRAY.set(BOARD_HALF - 1.2, 0, BOARD_HALF + 0.9);
  if (S.phase === 'thief' && !S.car && !S.pending && !drag) car.position.copy(CAR_TRAY);
  const tilt = THREE.MathUtils.degToRad(T.camTilt);
  const half = BOARD_HALF + 0.25;
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  // 上下の札（約 170px）を除いた高さに盤が収まるようにする。camZoom 0.75 でちょうど収まる
  const hudFrac = h / Math.max(200, h - 120);
  const needV = ((half + 0.15) * Math.sin(tilt) + 2.0 * Math.cos(tilt)) * hudFrac;
  const dV = needV / Math.tan(vf) + half * Math.cos(tilt);
  const dH = half * 0.98 / Math.tan(hf) + half * Math.cos(tilt);
  const dist = Math.max(dV, dH) * T.camZoom / 0.75;
  camera.position.set(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist);
  camera.lookAt(0, 0.8, 0.15);
  camera.updateProjectionMatrix();
  invalidate();
}
addEventListener('resize', fit);

/* ================= 毎コマ（動きがある時だけ描く） ================= */
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  let busy = tweens.length > 0 || !!drag || !!carAnim;
  for (let k = tweens.length - 1; k >= 0; k--) {
    const tw = tweens[k], u = Math.min(1, (now - tw.t0) / tw.dur);
    tw.fn(tw.e(u));
    if (u >= 1) { tweens.splice(k, 1); tw.res(); }
  }
  for (const h of helis) {
    const o = h.obj, dist = o.position.distanceTo(h.target);
    const moving = dist > 0.004;
    if (moving) {
      const prev = o.position.clone();
      o.position.lerp(h.target, 1 - Math.pow(0.0025, dt));
      const vel = o.position.clone().sub(prev);
      o.rotation.z += (THREE.MathUtils.clamp(vel.x * 6, -.35, .35) - o.rotation.z) * 0.2;
      o.rotation.x += (THREE.MathUtils.clamp(-vel.z * 6, -.35, .35) - o.rotation.x) * 0.2;
      h.spin = Math.min(1, h.spin + dt * 4);
    } else {
      o.rotation.z *= 0.8; o.rotation.x *= 0.8;
      h.spin = Math.max(0, h.spin - dt * 1.5);
      if (Math.abs(o.rotation.z) < 1e-3 && Math.abs(o.rotation.x) < 1e-3) { o.rotation.z = o.rotation.x = 0; }
    }
    // 回転翼は動く時だけ回し、止まると惰性でゆっくり止まる
    if (h.spin > 0) { h.rotor.rotation.y += dt * 26 * h.spin; h.tailRotor.rotation.z += dt * 30 * h.spin; }
    if (moving || h.spin > 0 || o.rotation.z || o.rotation.x) busy = true;
    const hy = o.position.y - 0.45;
    h.beam.scale.set(1, hy, 1); h.beam.position.set(o.position.x, hy / 2, o.position.z);
    h.spot.position.set(o.position.x, 0.018, o.position.z);
  }
  if (drag && drag.kind === 'car' && drag.pos) car.position.lerp(drag.pos, 1 - Math.pow(0.0005, dt));
  else if (carAnim) {
    const u = Math.min(1, (now - carAnim.t0) / 260), e = ease.out(u);
    car.position.lerpVectors(carAnim.from, carAnim.to, e);
    car.position.y = Math.sin(e * Math.PI) * 0.2;
    if (u >= 1) carAnim = null;
  }
  for (const b of buildings) {
    b.group.position.y = b.lift * T.liftHeight;
    b.group.position.x = bPos(b.i, b.j).x + b.dx;
    b.group.rotation.z = THREE.MathUtils.clamp(b.lift * 0.12 - b.dx * 0.08, -0.35, 0.35); b.group.rotation.x = -b.lift * 0.08;
  }
  if (busy || dirty) { renderer.render(scene, camera); dirty = false; }
  requestAnimationFrame(frame);
}

/* ================= 調整パネル ================= */
function rebuildSizes() {
  FOOT = T.foot;
  Object.keys(geoCache).forEach(k => delete geoCache[k]);
  const lifts = buildings.map(b => b.lift);
  buildCity(S.seed);
  buildings.forEach((b, k) => b.lift = lifts[k] || 0);
  boardTex.image.getContext('2d') && drawBoard(boardTex.image.getContext('2d'), boardTex.image.width);
  boardTex.needsUpdate = true;
  const fg = frameGeo(); frames.forEach(f => f.geometry = fg);
  if (S.phase === 'thief') ghostBuildings(true);
  invalidate();
}
function buildTune() {
  if (!new URLSearchParams(location.search).has('tune')) return;
  const el = $('tune'); el.hidden = false;
  let html = '<h3>調整パネル（開発中だけ）</h3>';
  for (const k in T) {
    const [mn, mx, st] = TUNE_RANGE[k];
    html += `<label>${TUNE_LABEL[k]}<span id="v_${k}">${T[k]}</span></label><input type="range" id="t_${k}" min="${mn}" max="${mx}" step="${st}" value="${T[k]}">`;
  }
  html += '<button id="tuneCopy">値をコピー</button><textarea id="tuneOut" readonly hidden></textarea>';
  el.innerHTML = html;
  let rebuildTimer;
  for (const k in T) $('t_' + k).oninput = ev => {
    T[k] = +ev.target.value; $('v_' + k).textContent = T[k]; applyLight(); fit();
    if (k === 'heliSize') { helis.forEach(h => h.obj.scale.setScalar(T.heliSize)); invalidate(); }
    if (k === 'foot' || k === 'slim') { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuildSizes, 120); }
  };
  el.addEventListener('pointerdown', e => e.stopPropagation());
  $('tuneCopy').onclick = () => {
    const txt = '【調整値】ヘリパト\n' + Object.keys(T).map(k => `${k}: ${T[k]}  // ${TUNE_LABEL[k]}`).join('\n');
    const out = $('tuneOut'); out.hidden = false; out.value = txt; out.select();
    navigator.clipboard?.writeText(txt).catch(() => {});
  };
  const b = document.createElement('button'); b.textContent = '建物を持ち上げてみる';
  b.onclick = async () => { const x = bAt(2, 2); await tween(560, k => x.lift = k, ease.out); await wait(700); await tween(420, k => x.lift = 1 - k, ease.back); tock(.6, .8); };
  el.appendChild(b);
}

/* ================= はじめ ================= */
applyLight(); fit(); buildTune();
buildCity(1);
[[1, 1], [4, 2], [2, 4]].forEach(([a, b], k) => setHeli(helis[k], a, b, true));
car.visible = false;
drawHud(); hint('');
requestAnimationFrame(frame);
curtain({ kick: 'ボードゲーム', title: 'ヘリパト（仮）', text: '警察は 3 台のヘリで街をまわり、建物の下に隠れた泥棒の車を探します。<br>1 台の iPad を回して遊びます。', btn: 'はじめる' })
  .then(newGame);
