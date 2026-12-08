/* Gran Premio Galleon – motore 3D (three.js r170, MIT)
   Cavalli modellati in 3D con galoppo animato, pista, tribune, steccati,
   gabbie di partenza, traguardo e telecamera da diretta TV.
   Se WebGL non c'è, il gioco resta sul disegno 2D. */
window.R3 = { ok: false };
(async () => {
  if (typeof MODE !== 'undefined' && MODE !== 'screen') return;
  let T;
  try { T = await import('./three.module.min.js'); } catch (e) { console.warn('3D non disponibile', e); return; }
  const glc = document.getElementById('gl');
  let ren;
  try { ren = new T.WebGLRenderer({ canvas: glc, antialias: true, powerPreference: 'high-performance' }); } catch (e) { return; }
  ren.setPixelRatio(1); ren.setSize(1920, 1080, false);
  ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap;
  ren.toneMapping = T.ACESFilmicToneMapping; ren.toneMappingExposure = .92;
  ren.outputColorSpace = T.SRGBColorSpace;

  const L = 420;                       // lunghezza pista in metri
  const LANE = 2.7;                    // larghezza corsia
  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(42, 1920 / 1080, .5, 900);
  const cvs = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
  const tex = (c, rx = 1, ry = 1) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
  const std = (color, o = {}) => new T.MeshStandardMaterial(Object.assign({ color, roughness: .55, metalness: .02 }, o));

  /* ---------- cielo, luci, nebbia ---------- */
  scene.background = tex(cvs(4, 512, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2f78c4'); g.addColorStop(.55, '#8cc8ee'); g.addColorStop(1, '#e8f3ec'); c.fillStyle = g; c.fillRect(0, 0, w, h); }));
  scene.background.wrapS = scene.background.wrapT = T.ClampToEdgeWrapping;
  scene.fog = new T.Fog('#d7ebef', 140, 520);
  scene.add(new T.HemisphereLight('#cfe9ff', '#4d7a2c', .85));
  const sun = new T.DirectionalLight('#fff1d6', 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 22, bottom: -22, near: 1, far: 140 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  scene.add(sun, sun.target);

  /* ---------- prato e pista ---------- */
  const turf = cvs(512, 512, (c, w, h) => {
    c.fillStyle = '#4e8c2c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#5a9a34'; c.fillRect(0, 0, w / 2, h);
    for (let i = 0; i < 9000; i++) { c.fillStyle = Math.random() < .5 ? 'rgba(20,60,10,.18)' : 'rgba(170,220,110,.14)'; c.fillRect(Math.random() * w, Math.random() * h, 2, 3); }
  });
  const ground = new T.Mesh(new T.PlaneGeometry(2400, 600), std('#ffffff', { map: tex(turf, 2400 / 14, 600 / 14), roughness: .95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(L / 2, 0, 0); ground.receiveShadow = true; scene.add(ground);

  const white = std('#f4f1e8', { roughness: .4 });
  const dashTex = tex(cvs(64, 8, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w * .6, h); }), 1, 1);
  const laneGroup = new T.Group(); scene.add(laneGroup);
  const railGroup = new T.Group(); scene.add(railGroup);

  function rail(z) {
    const g = new T.Group();
    const top = new T.Mesh(new T.BoxGeometry(L + 260, .12, .14), white); top.position.set(L / 2, 1.05, z); top.castShadow = true; g.add(top);
    const n = Math.round((L + 260) / 3.5), post = new T.InstancedMesh(new T.BoxGeometry(.1, 1.05, .1), white, n), m = new T.Matrix4();
    for (let i = 0; i < n; i++) { m.makeTranslation(-130 + i * 3.5, .52, z); post.setMatrixAt(i, m); }
    post.castShadow = true; g.add(post); return g;
  }
  let laneCount = 0;
  function buildLanes(n) {
    if (n === laneCount) return; laneCount = n;
    laneGroup.clear(); railGroup.clear();
    const half = n * LANE / 2;
    for (let i = 1; i < n; i++) {
      const t = dashTex.clone(); t.needsUpdate = true; t.repeat.set((L + 60) / 3, 1);
      const m = new T.Mesh(new T.PlaneGeometry(L + 60, .09), new T.MeshBasicMaterial({ map: t, transparent: true, opacity: .7 }));
      m.rotation.x = -Math.PI / 2; m.position.set(L / 2 + 20, .015, -half + i * LANE); laneGroup.add(m);
    }
    for (let i = 0; i < n; i++) {               // numeri dipinti alla partenza
      const s = numSprite(String(i + 1), '#ffffff', 'rgba(0,0,0,0)'); s.position.set(-3.2, .05, laneZ(i, n)); s.scale.set(1.3, 1.3, 1);
      s.material.rotation = 0; laneGroup.add(s);
    }
    railGroup.add(rail(-half - 1.2), rail(half + 1.4));
  }
  const laneZ = (i, n) => (i - (n - 1) / 2) * LANE;

  /* ---------- tribune, colline, cartelloni ---------- */
  let stands = null;
  function buildBackdrop() {
    if (stands || typeof STANDS === 'undefined' || !STANDS) return;
    const st = tex(STANDS, 1, 1); st.wrapT = T.ClampToEdgeWrapping;
    const W = 2200; st.repeat.set(W / 46, 1);
    stands = new T.Mesh(new T.PlaneGeometry(W, 8.4), new T.MeshStandardMaterial({ map: st, roughness: .9 }));
    stands.position.set(L / 2, 4.1, -24); scene.add(stands);
    const roof = new T.Mesh(new T.BoxGeometry(W, .6, 7), std('#0f3d2a')); roof.position.set(L / 2, 8.6, -27); roof.castShadow = true; scene.add(roof);
    if (typeof HILLS2 !== 'undefined' && HILLS2) { const ht = tex(HILLS2, 1, 1); ht.repeat.set(4, 1); ht.wrapT = T.ClampToEdgeWrapping; const hills = new T.Mesh(new T.PlaneGeometry(2600, 70), new T.MeshBasicMaterial({ map: ht, transparent: true, fog: true })); hills.position.set(L / 2, 22, -260); scene.add(hills); }
  }

  /* ---------- traguardo, paletti, gabbie ---------- */
  function label(text, w = 512, h = 128, bg = '#b3122e', fg = '#fff', font = 'bold 86px Bebas Neue, Impact') {
    return cvs(w, h, (c) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 4); });
  }
  const finish = new T.Group(); scene.add(finish);
  (function buildFinish() {
    const red = std('#b3122e');
    for (const z of [-11, 11]) { const p = new T.Mesh(new T.CylinderGeometry(.12, .12, 6.4, 12), white); p.position.set(0, 3.2, z); p.castShadow = true; finish.add(p); }
    const banner = new T.Mesh(new T.BoxGeometry(.2, 1.3, 22.4), [red, red, red, red, std('#fff', { map: tex(label('A R R I V O', 1024, 128)) }), std('#fff', { map: tex(label('A R R I V O', 1024, 128)) })]);
    banner.position.set(0, 6.6, 0); banner.castShadow = true; finish.add(banner);
    const ck = tex(cvs(64, 64, (c) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#fff'; c.fillRect(i * 8, j * 8, 8, 8); } }), 1, 40);
    const line = new T.Mesh(new T.PlaneGeometry(.6, 30), new T.MeshStandardMaterial({ map: ck, roughness: .8 })); line.rotation.x = -Math.PI / 2; line.position.set(0, .02, 0); line.receiveShadow = true; finish.add(line);
    finish.position.x = L;
  })();
  const poles = new T.Group(); scene.add(poles);
  for (let m = 100; m < L; m += 100) {
    const g = new T.Group(), p = new T.Mesh(new T.CylinderGeometry(.08, .08, 2.4, 8), white); p.position.y = 1.2; g.add(p);
    const d = new T.Mesh(new T.CylinderGeometry(.55, .55, .08, 24), [std('#b3122e'), std('#fff', { map: tex(label(String(L - m), 256, 256, '#b3122e', '#fff', 'bold 120px Bebas Neue, Impact')) }), std('#b3122e')]);
    d.rotation.x = Math.PI / 2; d.position.y = 2.75; g.add(d); g.position.x = m; g.userData.far = true; poles.add(g);
  }
  const gate = new T.Group(); scene.add(gate); let gateDoors = [], gateN = 0;
  function buildGate(n) {
    if (gateN === n) return; gateN = n; gate.clear(); gateDoors = [];
    const green = std('#1f6b3a', { roughness: .5 }), half = n * LANE / 2;
    const beam = new T.Mesh(new T.BoxGeometry(1.6, .35, n * LANE + .4), green); beam.position.set(-.3, 2.75, 0); beam.castShadow = true; gate.add(beam);
    for (let i = 0; i <= n; i++) { const p = new T.Mesh(new T.BoxGeometry(1.6, 2.75, .12), green); p.position.set(-.3, 1.38, -half + i * LANE); p.castShadow = true; gate.add(p); }
    const doorTex = tex(cvs(16, 128, (c) => { for (let k = 0; k < 8; k++) { c.fillStyle = k % 2 ? '#b3122e' : '#f3efe4'; c.fillRect(0, k * 16, 16, 16); } }));
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const pv = new T.Group(); pv.position.set(.5, 0, laneZ(i, n) + s * LANE / 2);
      const d = new T.Mesh(new T.BoxGeometry(.06, 1.9, LANE / 2 - .08), std('#fff', { map: doorTex })); d.position.set(0, 1.25, -s * (LANE / 4)); d.castShadow = true; pv.add(d);
      pv.userData.s = s; gate.add(pv); gateDoors.push(pv);
    }
  }

  /* ---------- etichette e numeri ---------- */
  function numSprite(t, fg, bg) {
    const c = cvs(128, 128, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 128, 128); x.fillStyle = fg; x.font = 'bold 96px Bebas Neue, Impact'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 64, 70); });
    return new T.Sprite(new T.SpriteMaterial({ map: tex(c), transparent: true, depthWrite: false }));
  }
  function nameSprite(num, name, silk) {
    const c = cvs(512, 96, (x) => {
      x.font = 'bold 54px Barlow Condensed, Arial Narrow, sans-serif'; const txt = num + '  ' + name, w = Math.min(500, x.measureText(txt).width + 46);
      x.fillStyle = 'rgba(8,20,14,.86)'; x.beginPath(); x.roundRect((512 - w) / 2, 10, w, 76, 14); x.fill();
      x.fillStyle = silk.c; x.fillRect((512 - w) / 2, 10, 12, 76);
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 256 + 6, 50);
    });
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex(c), transparent: true, depthTest: false })); s.scale.set(3.4, .64, 1); s.renderOrder = 10; return s;
  }

  /* ---------- il cavallo 3D ---------- */
  const capsule = (r, l, mat, seg = 10) => { const m = new T.Mesh(new T.CapsuleGeometry(r, l, 6, seg), mat); m.castShadow = true; return m; };
  const sphere = (r, mat, w = 20, h = 14) => { const m = new T.Mesh(new T.SphereGeometry(r, w, h), mat); m.castShadow = true; return m; };
  function silkTex(S, pat) {
    return tex(cvs(128, 128, (c) => { c.fillStyle = S.c; c.fillRect(0, 0, 128, 128); c.fillStyle = S.c2;
      if (pat === 0) { c.save(); c.translate(64, 64); c.rotate(.7); c.fillRect(-14, -90, 28, 180); c.restore(); }
      else if (pat === 1) { for (let i = 0; i < 4; i++) c.fillRect(0, 8 + i * 32, 128, 14); }
      else { c.fillRect(0, 44, 128, 40); } }));
  }
  const S = .0145, P2 = (x, y) => [x * S, -y * S];
  function shapeFrom(pts, ox = 0, oy = 0) {           // pts: [start, [c1,c2,end]...] in coordinate 2D
    const sh = new T.Shape(); const [x0, y0] = P2(pts[0][0] - ox, pts[0][1] - oy); sh.moveTo(x0, y0);
    for (const seg of pts.slice(1)) { if (seg.length === 2) { const [x, y] = P2(seg[0] - ox, seg[1] - oy); sh.lineTo(x, y); } else { const a = P2(seg[0] - ox, seg[1] - oy), b = P2(seg[2] - ox, seg[3] - oy), c = P2(seg[4] - ox, seg[5] - oy); sh.bezierCurveTo(...a, ...b, ...c); } }
    return sh;
  }
  const BODY3 = [[60, -84], [58, -64, 42, -52, 22, -52], [-2, -51, -24, -53, -42, -58], [-58, -61, -67, -73, -65, -87], [-63, -99, -48, -105, -30, -101], [-12, -97, 10, -97, 28, -101], [42, -104, 56, -100, 62, -92]];
  const NECK3 = [[26, -101], [44, -112, 58, -128, 74, -141], [82, -147, 92, -142, 98, -133], [106, -123, 114, -112, 117, -106], [119, -100, 111, -96, 104, -98], [96, -101, 89, -109, 84, -113], [76, -110, 70, -99, 64, -86], [50, -78]];
  const geoCache = {};
  function extr(key, pts, ox, oy, depth, bev) {
    if (!geoCache[key]) { const g = new T.ExtrudeGeometry(shapeFrom(pts, ox, oy), { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * .22, bevelSegments: 6, curveSegments: 28 }); g.translate(0, 0, -depth / 2); g.computeVertexNormals(); geoCache[key] = g; }
    return geoCache[key];
  }
  function limb(a, b, r1, r2, mat) {                     // segmento rastremato tra due punti 2D
    const [x1, y1] = P2(...a), [x2, y2] = P2(...b), len = Math.hypot(x2 - x1, y2 - y1);
    const m = new T.Mesh(new T.CylinderGeometry(r2, r1, len, 12), mat); m.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
    m.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2; m.castShadow = true; return m;
  }
  function makeHorse(h) {
    const C = h.coat, Sk = h.silk;
    const coat = std(C.b, { roughness: .36, metalness: .1 });
    const coatD = std(C.d, { roughness: .45 }), legM = std(C.leg, { roughness: .45 }), maneM = std(C.m, { roughness: .75 }), hoofM = std('#16100c', { roughness: .5 });
    const root = new T.Group(), body = new T.Group(); root.add(body); const LIFT = .25;
    const trunk = new T.Mesh(extr('body', BODY3, 0, 0, .3, .17), coat); trunk.castShadow = true; body.add(trunk);
    // collo + testa (ruotano attorno al garrese)
    const neck = new T.Group(); neck.position.set(44 * S, 96 * S, 0); body.add(neck);
    const nh = new T.Mesh(extr('neck', NECK3, 44, -96, .12, .11), coat); nh.castShadow = true; neck.add(nh);
    const mane = []; for (let k = 0; k < 9; k++) { const f = k / 8, bx = lerp(30, 74, f), by = lerp(-104, -141, f) + 2; const m = limb([bx - 44, by + 96], [bx - 58, by + 96 + 7], .035, .012, maneM); m.position.z = 0; neck.add(m); mane.push(m); }
    for (const z of [-.1, .1]) {
      const ear = new T.Mesh(new T.ConeGeometry(.045, .2, 8), coatD); const [ex, ey] = P2(79 - 44, -146 + 96); ear.position.set(ex, ey, z * .6); ear.rotation.z = .2; neck.add(ear);
      const [qx, qy] = P2(92 - 44, -130 + 96);
      const eye = new T.Mesh(new T.SphereGeometry(.032, 10, 8), std('#080504', { roughness: .1 })); eye.position.set(qx, qy, z * 1.45); neck.add(eye);
      const bl = new T.Mesh(new T.SphereGeometry(.07, 12, 8, 0, Math.PI), std(Sk.c, { side: T.DoubleSide })); bl.position.set(qx - .03, qy + .01, z * 1.65); bl.rotation.y = z > 0 ? 0 : Math.PI; neck.add(bl);
    }
    if (C === COATS[0] || C === COATS[2]) { const st = new T.Mesh(new T.CapsuleGeometry(.025, .2, 4, 8), std('#f4f4f4')); const [sx, sy] = P2(104 - 44, -122 + 96); st.position.set(sx, sy, 0); st.rotation.z = .75; st.scale.z = 4.2; neck.add(st); }
    { const sk = limb([88 - 44, -136 + 96], [112 - 44, -106 + 96], .13, .1, coat); sk.scale.z = 1.25; neck.add(sk); const jw = new T.Mesh(new T.SphereGeometry(.13, 14, 10), coat); jw.position.set(...P2(88 - 44, -116 + 96), 0); jw.scale.set(1, 1.1, 1.2); neck.add(jw); }
    { const mz = new T.Mesh(new T.SphereGeometry(.12, 14, 10), coatD); mz.position.set(...P2(111 - 44, -104 + 96), 0); mz.scale.set(1.1, .9, 1.05); neck.add(mz); for (const z of [-.08, .08]) { const ns = new T.Mesh(new T.SphereGeometry(.025, 8, 6), std('#0a0605')); ns.position.set(...P2(116 - 44, -106 + 96), z); neck.add(ns); } }
    const bridle = limb([98 - 44, -128 + 96], [110 - 44, -103 + 96], .016, .016, std('#2a1a10')); bridle.scale.z = 9; neck.add(bridle);
    // coda
    const tail = new T.Group(); tail.position.set(...P2(-61, -93), 0); body.add(tail);
    const tc = new T.CatmullRomCurve3([new T.Vector3(0, 0, 0), new T.Vector3(-.22, -.05, 0), new T.Vector3(-.42, -.28, 0), new T.Vector3(-.52, -.62, 0)]);
    const tg = new T.Mesh(new T.TubeGeometry(tc, 16, .07, 8), maneM); tg.castShadow = true; tg.scale.z = 1.4; tail.add(tg);
    // gambe
    const legs = [];
    const mkLeg = (x, y, z, front, far) => {
      const hip = new T.Group(); hip.position.set(x * S, -y * S, z); body.add(hip);
      const L1 = (front ? 38 : 36) * S * 1.22, L2 = (front ? 36 : 38) * S * 1.24;
      const up = new T.Mesh(new T.CylinderGeometry(front ? .085 : .095, front ? .15 : .18, L1, 12), far ? coatD : coat); up.position.y = -L1 / 2; up.castShadow = true; hip.add(up);
      const kj = new T.Mesh(new T.SphereGeometry(.088, 10, 8), far ? coatD : coat); kj.position.y = -L1; hip.add(kj);
      const knee = new T.Group(); knee.position.y = -L1; hip.add(knee);
      const lo = new T.Mesh(new T.CylinderGeometry(.055, .07, L2, 10), legM); lo.position.y = -L2 / 2; lo.castShadow = true; knee.add(lo);
      const fet = new T.Mesh(new T.SphereGeometry(.07, 10, 8), legM); fet.position.y = -L2 + .04; knee.add(fet);
      const hoof = new T.Mesh(new T.CylinderGeometry(.06, .085, .09, 12), hoofM); hoof.position.y = -L2 - .02; hoof.castShadow = true; knee.add(hoof);
      legs.push({ hip, knee, front });
    };
    mkLeg(-40, -78, -.17, false, true); mkLeg(40, -76, -.17, true, true); mkLeg(-40, -78, .17, false, false); mkLeg(40, -76, .17, true, false);
    // sottosella col numero
    const ncv = cvs(128, 96, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 96); c.strokeStyle = Sk.c; c.lineWidth = 10; c.strokeRect(5, 5, 118, 86); c.fillStyle = '#111'; c.font = 'bold 70px Barlow Condensed, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(h.num, 64, 52); });
    const nm = std('#fff', { map: tex(ncv) });
    const cloth = new T.Mesh(new T.BoxGeometry(38 * S, 27 * S, .7), [std('#fff'), std('#fff'), std(Sk.c), std('#fff'), nm, nm]);
    cloth.position.set(4 * S, 90 * S, 0); cloth.rotation.z = .04; cloth.castShadow = true; body.add(cloth);
    const saddle = new T.Mesh(new T.CapsuleGeometry(.09, .25, 4, 10), std('#3a2214', { roughness: .4 })); saddle.rotation.z = Math.PI / 2; saddle.position.set(8 * S, 101 * S, 0); saddle.scale.z = 3.4; body.add(saddle);
    // fantino
    const jk = new T.Group(); body.add(jk); jk.scale.setScalar(1.3); jk.position.set(-.03, -.42, 0);
    const silkM = std('#fff', { map: silkTex(Sk, h.pat), roughness: .3, metalness: .12 }), silkSolid = std(Sk.c, { roughness: .3 }), wht = std('#f1ece2'), blk = std('#111', { roughness: .25 });
    const torso = limb([0, -110], [27, -124], .15, .12, silkM); torso.scale.z = 1.05; jk.add(torso);
    const head = new T.Mesh(new T.SphereGeometry(.1, 16, 12), std('#e3b08a')); head.position.set(...P2(35, -130), 0); jk.add(head);
    const helm = new T.Mesh(new T.SphereGeometry(.118, 18, 10, 0, Math.PI * 2, 0, Math.PI * .55), silkSolid); helm.position.set(...P2(34, -131), 0); helm.rotation.z = -.4; helm.castShadow = true; jk.add(helm);
    const goggles = new T.Mesh(new T.BoxGeometry(.04, .035, .2), blk); goggles.position.set(...P2(41, -130), 0); jk.add(goggles);
    const arms = [];
    for (const z of [-.16, .16]) {
      const leg1 = limb([2, -110], [22, -105], .07, .06, wht); leg1.position.z = z; jk.add(leg1);
      const leg2 = limb([22, -105], [13, -91], .055, .05, blk); leg2.position.z = z * 1.25; jk.add(leg2);
      const a = new T.Group(); a.position.z = z * 1.05; jk.add(a);
      a.add(limb([26, -122], [37, -111], .05, .045, silkSolid), limb([37, -111], [51, -113], .045, .04, silkSolid));
      const glove = new T.Mesh(new T.SphereGeometry(.04, 8, 6), std('#f5f5f5')); glove.position.set(...P2(51, -113), 0); a.add(glove);
      arms.push(a);
    }
    const sh = new T.Mesh(new T.CircleGeometry(1.25, 24), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .2, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.scale.set(1.2, .42, 1); sh.position.y = .02; root.add(sh); sh.castShadow = false;
    const tag = nameSprite(h.num, h.nome, Sk); tag.position.set(.2, 3.0, 0); root.add(tag);
    root.userData = { LIFT, body, neck, tail, legs, jk, arms, tag, sh, mane };
    root.traverse(o => { if (o.isMesh && o !== sh) o.receiveShadow = true; });
    scene.add(root); return root;
  }
  function animate(o, p, m, t) {
    const u = o.userData, P = Math.PI * 2;
    const bob = m * (.11 * Math.max(0, Math.sin(P * p + .4))) + (1 - m) * Math.sin(t * 2) * .008;
    u.body.position.y = u.LIFT + bob; u.body.rotation.z = -m * .055 * Math.sin(P * p + 1);
    u.neck.rotation.z = -(m * (.2 + .07 * Math.sin(P * p + 2)) + (1 - m) * Math.sin(t * .8) * .03);
    u.tail.rotation.z = -(.15 + .45 * m) + Math.sin(t * 9 + p * P) * .07 * m + (1 - m) * .5;
    const offs = [.1, .6, 0, .5];
    u.legs.forEach((lg, i) => { const [a1, a2] = legAngles(p + offs[i], lg.front, m); lg.hip.rotation.z = a1; lg.knee.rotation.z = a2 - a1; });
    u.jk.position.y = -.42 - bob * .45; u.jk.rotation.z = m * .03 * Math.sin(P * p);
    u.arms.forEach(a => { a.position.x = m * .06 * Math.sin(P * p); });
    u.mane.forEach((mm, k) => { mm.rotation.z += 0; });
    u.tag.material.opacity = G.fase === 'lobby' ? 0 : 1;
    u.sh.scale.set(1.2 - bob, .42, 1);
  }

  /* ---------- polvere ---------- */
  const puffTex = tex(cvs(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(190,160,110,.9)'); g.addColorStop(1, 'rgba(190,160,110,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const puffs = Array.from({ length: 160 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; s.userData = { l: 0 }; scene.add(s); return s; });
  let puffI = 0;
  function puff(x, z) { const s = puffs[puffI++ % puffs.length]; s.visible = true; s.position.set(x - .9 + Math.random() * .3, .15, z + (Math.random() - .5) * .5); s.scale.setScalar(.4); s.userData = { l: 1, vx: -1 - Math.random() * 2, vy: .4 + Math.random() * .5 }; }

  /* ---------- mappa cavalli e render ---------- */
  const objs = new Map();
  let camX = 0, camInit = false;
  R3.render = (dt, t) => {
    buildBackdrop();
    const list = (typeof horses !== 'undefined' && horses) || [];
    const n = Math.max(2, list[0]?.n || 6);
    buildLanes(n); buildGate(n);
    const inRace = G.fase !== 'lobby';
    gate.visible = inRace && camX < 40; laneGroup.visible = inRace;
    const open = !['presentazione', 'countdown'].includes(G.fase);
    gateDoors.forEach(d => { d.rotation.y = lerp(d.rotation.y, open ? d.userData.s * 1.45 : 0, Math.min(1, dt * 6)); });
    // sincronizza i cavalli
    const ids = new Set(list.map(h => h.uid));
    for (const [k, o] of objs) if (!ids.has(k)) { scene.remove(o); o.traverse(x => { x.geometry?.dispose?.(); }); objs.delete(k); }
    let lead = 0;
    for (const h of list) {
      let o = objs.get(h.uid);
      if (!o || o.userData.n !== h.n || o.userData.num !== h.num) { if (o) scene.remove(o); o = makeHorse(h); o.userData.n = h.n; o.userData.num = h.num; objs.set(h.uid, o); }
      const x = h.prog * L, z = laneZ(h.lane, h.n);
      o.position.set(x, 0, z); lead = Math.max(lead, x);
      animate(o, h.p, h.m, t);
      if (h.m > .35 && Math.random() < h.m * .7) puff(x, z);
    }
    puffs.forEach(s => { const u = s.userData; if (u.l <= 0) { s.visible = false; return; } u.l -= dt * 1.4; s.position.x += u.vx * dt; s.position.y += u.vy * dt; s.scale.setScalar(.4 + (1 - u.l) * 1.6); s.material.opacity = Math.max(0, u.l) * .55; });
    // telecamera da diretta: segue il gruppo di testa
    const tgt = Math.min(Math.max(lead, 0), L + 6);
    if (!camInit) { camX = tgt; camInit = true; }
    camX = lerp(camX, tgt, Math.min(1, dt * 3.5));
    const half = n * LANE / 2, podio = G.fase === 'podio';
    if (R3.dbg) { R3.dbg(cam, camX); } else { cam.position.set(camX + .5, 4.4 + n * .3, half + 9 + n * .9); cam.lookAt(camX + 3, .9, -half * .25); }
    if (podio) { cam.position.x += Math.sin(t * .3) * 3; }
    sun.position.set(camX + 18, 40, 26); sun.target.position.set(camX, 0, 0);
    ren.render(scene, cam);
  };
  R3.ok = true; R3.T = T; R3.scene = scene;
  document.getElementById('gl').style.display = 'block';
})();
