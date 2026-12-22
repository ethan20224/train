// Threshold code lighting: rib-wall band source irradiance (pure TS mirror of the GLSL), gap, bounds, cost. Run: npm run threshold-light-test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OCULUS, THRESHOLD, funPortalHalfAng } from '../src/layoutMetro';
import { bandIrradiance, bandGlsl, bandHash, BAND_NODES, BAND_WEIGHTS, BAND_WRAP, BAND_SOFT, BAND_FEATHER, BAND_VFADE, BAND_DECK_FADE } from '../src/world/metro/voidLight';
import { THRESHOLD_LOOK, thresholdExposureTrim, thresholdLightSources } from '../src/world/metro/threshold/thresholdLight';

let passed = 0;
const test = (name: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${name}`); };
const bands = thresholdLightSources();
const lum = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const E = (r: number, ang: number, y = THRESHOLD.y, n = new THREE.Vector3(0, 1, 0)): number => {
  const p = new THREE.Vector3(OCULUS.cx + r * Math.cos(ang), y, OCULUS.cz + r * Math.sin(ang));
  const out = new THREE.Color(0, 0, 0);
  for (const b of bands) out.add(bandIrradiance(b, p, n));
  return lum(out);
};

test('band source count <= 3 (cost bound)', () => {
  assert.ok(bands.length >= 1 && bands.length <= 3, `got ${bands.length}`);
});

test('irradiance falls off monotonically from r=19.5 to r=10.5 (several azimuths)', () => {
  for (const deg of [30, 90, 135, 180, 250, 300]) {
    const a = (deg * Math.PI) / 180;
    let prev = Infinity;
    for (let r = 19.5; r >= 10.5 - 1e-9; r -= 0.5) {
      const e = E(r, a);
      assert.ok(e > 0, `zero at r=${r} az=${deg}`);
      assert.ok(e <= prev + 1e-9, `non-monotone at r=${r} az=${deg}: ${e} > ${prev}`);
      prev = e;
    }
  }
});

test('the funicular portal gap darkens its sector vs the median ring point', () => {
  const r = 19;
  const atPortal = E(r, 0);
  const ring: number[] = [];
  for (let k = 0; k < 72; k++) {
    const a = (k * 2 * Math.PI) / 72;
    const d = Math.min(a, 2 * Math.PI - a);
    if (d > funPortalHalfAng + 0.35) ring.push(E(r, a)); // away from the portal
  }
  ring.sort((x, y) => x - y);
  const median = ring[Math.floor(ring.length / 2)]!;
  assert.ok(atPortal < median * 0.92, `portal ${atPortal} vs median ${median}`);
  // the upper band (above the portal top, y > -27) carries no gap: portal azimuth equals the opposite azimuth exactly
  const up = bands[1]!;
  const at = (az: number): number => { const p = new THREE.Vector3(OCULUS.cx + r * Math.cos(az), -24, OCULUS.cz + r * Math.sin(az)); return lum(bandIrradiance(up, p, new THREE.Vector3(Math.cos(az), 0, Math.sin(az)))); };
  assert.ok(Math.abs(at(0) - at(Math.PI)) < 1e-9 && at(0) > 0, 'upper band is whole at the portal azimuth');
});

test('finite and non-negative on a 1 m grid over the annulus, floor and wall normals', () => {
  const normals = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)];
  let n = 0;
  for (let x = -22; x <= 22; x++) {
    for (let z = -22; z <= 22; z++) {
      const rr = Math.hypot(x, z);
      if (rr < THRESHOLD.rInner || rr > THRESHOLD.rOuter + 0.5) continue;
      for (const nm of normals) for (const y of [-30, -29, -26, -23]) {
        for (const b of bands) {
          const c = bandIrradiance(b, new THREE.Vector3(OCULUS.cx + x, y, OCULUS.cz + z), nm);
          assert.ok(Number.isFinite(c.r) && Number.isFinite(c.g) && Number.isFinite(c.b), `NaN at ${x},${z},${y}`);
          assert.ok(c.r >= 0 && c.g >= 0 && c.b >= 0, `negative at ${x},${z},${y}`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 5000);
});

test('4-tap quadrature agrees with a 2000-tap reference within 12% on the floor', () => {
  const b = bands[0]!;
  const ref = (p: THREE.Vector3): number => {
    // brute-force azimuth integral of the same closed-form y-kernel, uncapped taps
    const pr = [p.x - b.cx, p.z - b.cz];
    const rho = Math.hypot(pr[0]!, pr[1]!);
    const N = 2000; let s = 0;
    const phiC = Math.atan2(pr[1]!, pr[0]!);
    const th = Math.PI - 0.5 * Math.PI * Math.min(rho / b.radius, 1);
    for (let i = 0; i < N; i++) {
      const phi = phiC - th + ((i + 0.5) * 2 * th) / N;
      const u = [Math.cos(phi), Math.sin(phi)];
      const bb = pr[0]! * u[0]! + pr[1]! * u[1]!;
      const d = -bb + Math.sqrt(Math.max(bb * bb + b.radius * b.radius - rho * rho, 0));
      const q = [pr[0]! + d * u[0]!, pr[1]! + d * u[1]!];
      const tw = Math.atan2(q[1]!, q[0]!);
      let mask = 1;
      for (const g of b.gaps ?? []) {
        let dd = Math.abs(tw - g.center) % (2 * Math.PI); if (dd > Math.PI) dd = 2 * Math.PI - dd;
        const t = Math.min(Math.max((dd - g.halfWidth) / BAND_FEATHER, 0), 1);
        mask *= t * t * (3 - 2 * t);
      }
      const D2 = d * d + BAND_SOFT, D = Math.sqrt(D2);
      const a = b.yMin - p.y, c = b.yMax - p.y;
      const F = (y: number): number => y / (2 * D2 * (D2 + y * y)) + Math.atan(y / D) / (2 * D2 * D);
      const I0 = F(c) - F(a), I1 = 0.5 * (1 / (D2 + a * a) - 1 / (D2 + c * c));
      const g = D2 * I1; const gref = c / Math.sqrt(D2 + c * c) - a / Math.sqrt(D2 + a * a); void I0;
      s += (Math.max(g + BAND_WRAP * gref, 0) / (1 + BAND_WRAP)) * mask;
    }
    return (s * 2 * th) / N;
  };
  // reference compared only for the lower band without its gap contribution at non-portal azimuths
  const p = new THREE.Vector3(OCULUS.cx + 15 * Math.cos(2), THRESHOLD.y, OCULUS.cz + 15 * Math.sin(2));
  const one = bands[0]!;
  const unit = bandIrradiance({ ...one, color: new THREE.Color(1, 1, 1), intensity: 1 }, p, new THREE.Vector3(0, 1, 0)).g;
  const want = ref(p) / Math.PI;
  assert.ok(Math.abs(unit - want) / want < 0.12, `4-tap ${unit} vs ref ${want}`);
});

test('GLSL embeds the same constants as the TS mirror', () => {
  const g = bandGlsl(bands, 'tst');
  for (const n of BAND_NODES) assert.ok(g.includes(n.toFixed(6)), `node ${n}`);
  for (const w of BAND_WEIGHTS) assert.ok(g.includes(w.toFixed(6)), `weight ${w}`);
  assert.ok(g.includes(BAND_WRAP.toFixed(4)) && g.includes(BAND_SOFT.toFixed(4)) && g.includes(BAND_FEATHER.toFixed(4)));
  assert.ok(g.includes(BAND_VFADE[0].toFixed(1)) && g.includes(BAND_VFADE[1].toFixed(1)));
  assert.ok(g.includes('tstBandLight'));
  assert.ok(g.includes('bg0'), 'same-drum bands hoist the 4 azimuth taps');
  assert.equal((g.match(/atan\(/g) ?? []).length >= 1, true);
  // vertical fade cuts out outside the Threshold (keeps rim and Crossing free of band cost)
  assert.equal(lum(bandIrradiance(bands[0]!, new THREE.Vector3(OCULUS.cx + 15, 0, OCULUS.cz), new THREE.Vector3(0, 1, 0))), 0);
  // bandHash changes when intensity or color changes
  const altered = [{ ...bands[0]!, intensity: bands[0]!.intensity + 0.1 }, bands[1]!];
  assert.notEqual(bandHash(bands), bandHash(altered));
});

test('the deck blocks the bands: full on the floor, nothing below the fade', () => {
  assert.ok(E(12, 2) > 0);
  assert.equal(E(12, 2, THRESHOLD.y - BAND_DECK_FADE), 0);
  assert.equal(E(12, 2, THRESHOLD.y - 8), 0);
});

test('THRESHOLD_LOOK: warm white, HDR emitter, seam trim behaves', () => {
  const c = THRESHOLD_LOOK.color;
  assert.ok(c.r >= c.g && c.g >= c.b, 'warm ordering (no blue bias)');
  assert.ok(c.b / c.r > 0.18 && c.b / c.r < 0.5, `warm white ratio ${c.b / c.r}`);
  assert.ok(THRESHOLD_LOOK.intensity > 1.2, 'HDR emitter convention');
  assert.equal(thresholdExposureTrim(-10), 1);
  assert.equal(thresholdExposureTrim(-22), 1);
  assert.ok(Math.abs(thresholdExposureTrim(-28.3) - THRESHOLD_LOOK.exposureTrim) < 1e-9, 'full trim at eye height on the deck');
  // released below the deck: the sky-hole ride, the Crossing and the platforms keep their own exposure
  for (const y of [-33, -33.1, -40, -60, -80]) assert.ok(Math.abs(thresholdExposureTrim(y) - 1) < 1e-9, `released at ${y}`);
  for (let y = -20; y > -35; y -= 0.1) assert.ok(Math.abs(thresholdExposureTrim(y) - thresholdExposureTrim(y - 0.1)) < 0.01, `no step at ${y.toFixed(1)}`);
  assert.ok(thresholdExposureTrim(-24) <= 1 && thresholdExposureTrim(-24) >= THRESHOLD_LOOK.exposureTrim);
});

console.log(`threshold-light-test: ${passed} passed`);
