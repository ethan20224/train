// Live check of the Threshold centrepieces in a real browser (needs the dev server; DEV_URL to choose it). Usage: node scripts/centrepieces-check.mjs
//  - nothing in the scene stands inside the volume the pendulum sweeps, triangle by triangle;
//  - the flaps settle on the timetable's own rows, and the city's train lights follow the live trains;
//  - no console errors.
import { launch, open } from './lib.mjs';

const browser = await launch();
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); };
try {
  const { page, errors } = await open(browser, 'cam=pendulum&autostart=1&q=high&timescale=5', { noHmr: true, w: 960, h: 600 });
  const sweep = await page.evaluate(async () => {
    const { THRESHOLD_CENTREPIECES: TC } = await import('/src/layoutMetro.ts');
    const P = TC.pendulum, L = P.pivotY - P.bobY, scene = window.__meridian.scene;
    const own = new Set(['pendulumBob', 'pendulumPegs', 'pendulumLettering']), hits = {};
    let tested = 0, nearest = 9;
    const V = scene.position.constructor, M = scene.matrixWorld.constructor;
    const a = new V(), b = new V(), c = new V(), m = new M(), im = new M();
    scene.updateMatrixWorld(true);
    const reach = P.amplitude + P.bobR + 0.02;
    scene.traverse((o) => {
      if (!o.isMesh || own.has(o.name) || !o.geometry.getAttribute('position') || o.geometry.isInstancedBufferGeometry) return;
      for (let p = o; p; p = p.parent) if (!p.visible) return;
      const pos = o.geometry.getAttribute('position'), idx = o.geometry.index, n = idx ? idx.count : pos.count;
      for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
        m.copy(o.matrixWorld);
        if (o.isInstancedMesh) { o.getMatrixAt(k, im); m.multiply(im); }
        for (let i = 0; i + 2 < n; i += 3) {
          a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m); b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(m); c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(m);
          if (Math.min(a.x, b.x, c.x) > P.x + reach || Math.max(a.x, b.x, c.x) < P.x - reach || Math.min(a.z, b.z, c.z) > P.z + reach || Math.max(a.z, b.z, c.z) < P.z - reach) continue;
          if (Math.min(a.y, b.y, c.y) > P.pivotY - 0.05 || Math.max(a.y, b.y, c.y) < -29.96) continue;
          tested++;
          const s = Math.min(400, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / 0.04));
          for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) {
            const f = u / s, g = v / s, x = a.x + (b.x - a.x) * f + (c.x - a.x) * g, y = a.y + (b.y - a.y) * f + (c.y - a.y) * g, z = a.z + (b.z - a.z) * f + (c.z - a.z) * g;
            if (y > P.pivotY - 0.05 || y < -29.96) continue;
            const dy = y - P.bobY, ball = Math.abs(dy) < P.bobR + 0.03 ? Math.sqrt(Math.max(0, (P.bobR + 0.03) ** 2 - dy * dy)) : 0.03;
            const gap = Math.hypot(x - P.x, z - P.z) - (P.amplitude * (P.pivotY - y)) / L - ball;
            if (gap < nearest) nearest = gap;
            if (gap < 0) hits[o.name || o.type] = (hits[o.name || o.type] ?? 0) + 1;
          }
        }
      }
    });
    return { tested, hits, nearest };
  });
  check('pendulum sweeps through nothing', Object.keys(sweep.hits).length === 0 && sweep.tested > 100, `${sweep.tested} triangles near it, closest ${(sweep.nearest * 100).toFixed(1)} cm, hits ${JSON.stringify(sweep.hits)}`);

  // follow the station for a while: every settled board must equal the timetable, every light must sit on a live train
  const live = await page.evaluate(async () => {
    const { trainT } = await import('/src/world/metro/threshold/centrepieces/cityModel.ts');
    const { minutesText } = await import('/src/world/metro/threshold/centrepieces/flapModel.ts');
    const root = window.__meridian.scene.getObjectByName('metro').userData, out = { settled: 0, wrong: [], moving: 0, lights: 0, off: 0, orders: new Set() };
    const end = performance.now() + 45000;
    while (performance.now() < end) {
      await new Promise((r) => setTimeout(r, 250));
      const s = root.getCentrepieces(), trains = root.getTrains().filter((t) => t.phase !== 'gone');
      out.moving = Math.max(out.moving, s.board.moving);
      out.orders.add(s.board.rows.map((r) => r.track).join(''));
      if (s.board.moving === 0) {
        out.settled++;
        s.board.rows.forEach((r, i) => { const want = r.line.padEnd(8) + r.dest.padEnd(16) + r.platform + r.min; if (s.board.text[i] !== want) out.wrong.push(`${s.board.text[i]} / ${want}`); });
        for (const t of trains) if (t.phase === 'stopped' || t.phase === 'approaching') {
          const idx = ['meridian', 'vesper', 'halcyon'].indexOf(t.line) * 2 + t.track, row = s.board.rows.find((r) => r.track === idx), first = trains.filter((q) => q.line === t.line && q.track === t.track && (q.phase === 'stopped' || q.phase === 'approaching')).sort((p, q) => p.eta - q.eta)[0];
          if (first === t && ![0, 0.8].some((d) => minutesText(t.phase === 'stopped' ? 0 : t.eta + d) === row.min) && !(row.min === 'DUE' && t.phase === 'stopped')) out.wrong.push(`${t.line}${t.track} eta ${t.eta} shows ${row.min}`);
        }
      }
      for (const l of s.city) { out.lights++; const t = trains.find((q) => q.id === l.id); if (!t || Math.abs(trainT(t.line, t.track, t.s) - l.t) > 1e-9) out.off++; }
      if (s.city.length !== trains.length) out.off++;
    }
    return { ...out, orders: out.orders.size, wrong: out.wrong.slice(0, 4), wrongs: out.wrong.length };
  });
  check('board settles on the timetable', live.wrongs === 0 && live.settled > 20, `${live.settled} settled looks, up to ${live.moving} flaps turning, ${live.orders} row orders ${live.wrong.join('; ')}`);
  check('city lights sit on the live trains', live.off === 0 && live.lights > 20, `${live.lights} lights compared`);
  check('no console errors', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 600));
} finally { await browser.close(); }
process.exit(failed ? 1 : 0);
