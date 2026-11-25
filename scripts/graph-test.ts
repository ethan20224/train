// Node unit test of the track graph. Run: npm run graph-test
import assert from 'node:assert/strict';
import { network } from '../src/tracks/network';
import { angleDiff } from '../src/tracks/geom';
import { R_MAIN, R_YARD } from '../src/tracks/topology';
import { FLAGSHIP, TRACKS } from '../src/layout';

const g = network.graph;
let n = 0;
const ok = (name: string) => console.log(`ok   ${name}`, ++n);
assert.deepEqual(g.problems, [], `graph problems: ${g.problems.join('; ')}`);
ok('no structural problems (kinks, strays, bad degrees, ambiguous crossings, radii)');

// position gap at every node < 1 mm, tangent jump < 0.1 deg
let maxGap = 0;
let maxJump = 0;
for (const nd of g.nodes) {
  const hs: number[] = [];
  for (const eid of nd.edges) {
    const e = g.edges[eid]!;
    const s = e.a === nd.id ? e.s0 : e.s1;
    const p = g.paths[e.pathIdx]!.path.poseAt(s);
    maxGap = Math.max(maxGap, Math.hypot(p.x - nd.x, p.z - nd.z));
    hs.push(g.outHeading(nd, e));
  }
  if (nd.kind === 'plain') maxJump = Math.max(maxJump, Math.abs(angleDiff(hs[0]!, hs[1]! + Math.PI)));
  if (nd.kind === 'turnout') {
    const stemH = g.outHeading(nd, g.edges[nd.stem!]!);
    for (const eid of [nd.straight!, nd.diverging!]) maxJump = Math.max(maxJump, Math.abs(angleDiff(g.outHeading(nd, g.edges[eid]!), stemH + Math.PI)));
  }
  if (nd.kind === 'crossing') {
    for (const [a, b] of nd.pairs!) maxJump = Math.max(maxJump, Math.abs(angleDiff(g.outHeading(nd, g.edges[a]!), g.outHeading(nd, g.edges[b]!) + Math.PI)));
  }
}
console.log(`     max position gap ${(maxGap * 1000).toFixed(3)} mm, max tangent jump ${((maxJump * 180) / Math.PI).toFixed(5)} deg`);
assert.ok(maxGap < 0.001, `node gap ${maxGap}`);
assert.ok(maxJump < (0.1 * Math.PI) / 180, `tangent jump ${maxJump}`);
ok('G1 continuity at every node (gap < 1 mm, tangent jump < 0.1 deg)');

// every turnout's diverging radius >= minimum of its path
let minDiv = Infinity;
for (const t of network.turnouts) {
  const d = g.paths[g.edges[t.divergingEdge]!.pathIdx]!;
  assert.ok(t.divergingRadius >= d.minRadius - 1e-6, `turnout ${t.number}: R=${t.divergingRadius} < ${d.minRadius} (${d.id})`);
  minDiv = Math.min(minDiv, t.divergingRadius);
}
console.log(`     ${network.turnouts.length} turnouts, smallest diverging radius ${minDiv.toFixed(1)} m (main >= ${R_MAIN}, yard >= ${R_YARD})`);
ok('all turnouts respect their minimum diverging radius');

// all arcs of main routes >= 190, fan arcs >= 400
for (const d of g.paths) for (const s of d.path.segs) if (Math.abs(s.k) > 1e-9) assert.ok(1 / Math.abs(s.k) >= d.minRadius - 1e-6, `${d.id} arc R=${1 / Math.abs(s.k)}`);
ok('every arc respects its path minimum radius');

// gradient <= 2.5 %
let maxGrade = 0;
for (const d of g.paths) for (let s = 0; s <= d.path.length; s += 1) maxGrade = Math.max(maxGrade, Math.abs(d.path.slopeAt(s)));
console.log(`     max gradient ${(maxGrade * 100).toFixed(2)} %`);
assert.ok(maxGrade <= 0.025);
ok('gradient <= 2.5 %');

// platform tracks: T1, T2, F, T5, T6, straight through z 392
const PLATFORM_IDS = TRACKS.map((t) => t.id);
assert.deepEqual(PLATFORM_IDS, ['T1', 'T2', 'F', 'T5', 'T6'], 'platform tracks');
assert.deepEqual(g.paths.filter((d) => d.role === 'platform').map((d) => d.id).sort(), [...PLATFORM_IDS].sort(), 'platform-role paths');
for (const t of PLATFORM_IDS) {
  const p = g.pathById(t).path;
  for (let s = 0; s < 283; s += 5) assert.ok(Math.abs(p.poseAt(s).h) < 1e-12, `${t} not straight at s=${s}`);
}
ok('platform tracks T1, T2, F, T5, T6 are straight up to z 392');

// the Flagship line: straight at x = 0 for its whole length, 3.0 m gauge, touches no other path
{
  const F = g.pathById('F');
  assert.equal(F.gauge, FLAGSHIP.gauge, 'F gauge');
  assert.equal(F.startKind, 'buffer');
  assert.equal(F.endKind, 'far');
  assert.ok(network.farPaths.includes('F'), 'F is a far path');
  for (const sg of F.path.segs) assert.ok(Math.abs(sg.k) < 1e-12, 'F has a curved segment');
  for (let s = 0; s <= F.path.length; s += 1) {
    const q = F.path.poseAt(s);
    assert.ok(Math.abs(q.x) < 1e-9 && Math.abs(q.h) < 1e-12, `F leaves x = 0 at s=${s}`);
  }
  assert.ok(F.path.poseAt(F.path.length).z >= 2000 - 1e-6, 'F runs on to z 2000');
  const fi = g.indexOfPath('F');
  assert.equal(g.pathEdges[fi]!.length, 1, `F is split into ${g.pathEdges[fi]!.length} edges (a node on it)`);
  const e = g.edges[g.pathEdges[fi]![0]!]!;
  for (const n of [e.a, e.b]) assert.equal(g.nodes[n]!.kind, 'end', 'F end nodes');
  for (const o of network.overpasses) assert.ok(o.over !== 'F' && o.under !== 'F', `overpass with F: ${o.over}/${o.under}`);
  // nothing else comes within the broad-gauge envelope (body 6.0 m + 1 m) of the F line north of the buffers
  for (const d of g.paths) {
    if (d.id === 'F') continue;
    for (let s = 0; s <= d.path.length; s += 1) {
      const q = d.path.poseAt(s);
      assert.ok(Math.abs(q.x) > FLAGSHIP.bodyWidth / 2 + 1.6 + 1, `${d.id} within the F envelope at (${q.x.toFixed(2)}, ${q.z.toFixed(1)})`);
    }
  }
}
ok('F: straight at x = 0 to z 2000, 3.0 m gauge, a single edge between buffer and far end, no other path near it');

for (const o of network.overpasses) assert.ok(o.clearance >= 5.5, `overpass clearance ${o.clearance}`);
console.log(`     ${network.overpasses.length} grade-separated crossings, min clearance ${Math.min(...network.overpasses.map((o) => o.clearance)).toFixed(2)} m`);
ok('flyover clearance >= 5.5 m rail-to-rail');

// yard / shed clearance
const sbox = { x0: -40, x1: -33, z0: 388, z1: 397 };
const hut = { x0: 33, x1: 36.5, z0: 386, z1: 390.5 };
for (const d of g.paths) for (let s = 0; s <= d.path.length; s += 1) {
  const p = d.path.poseAt(s);
  for (const b of [sbox, hut]) assert.ok(!(p.x > b.x0 - 2 && p.x < b.x1 + 2 && p.z > b.z0 - 2 && p.z < b.z1 + 2), `${d.id} enters keep-clear footprint at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
  if (p.z < 392 && p.z > 108.4) assert.ok(d.role === 'platform', `${d.id} below z 392`);
}
ok('signal box / lamp hut footprints stay clear (2 m margin); only platform tracks below z 392');

// Route coverage. Movements obey point rules (no branch-to-branch, no reversing), so inbound / outbound sets differ.
// The throat is two independent halves (T1/T2 west, T5/T6 east) flanking the F line; nothing crosses between them.
import { Traffic } from '../src/trains/traffic';
const tf = new Traffic(() => 0.5);
const kOf = (id: string): number => TRACKS.findIndex((t) => t.id === id);
const plat = TRACKS.map((_, k) => k);
const sidings = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4'];
const xFar = (far: string): number => {
  const p = g.pathById(far).path;
  return p.poseAt(p.length).x;
};
let depOk = 0;
let arrOk = 0;
const arrBy = new Map<string, number>();
const platDep = new Array(TRACKS.length).fill(0);
const platArr = new Array(TRACKS.length).fill(0);
for (const k of plat) {
  const side = Math.sign(TRACKS[k]!.centerX);
  for (const far of network.farPaths) {
    const dep = !!tf.departureRoute(k, far, 0);
    const arr = !!tf.arrivalRoute(far, k, 0);
    if (far === 'G') assert.equal(dep, k === kOf('T6'), `goods line G from platform ${TRACKS[k]!.id}: ${dep}`);
    if (far === 'F' || k === kOf('F')) assert.equal(dep && arr, far === 'F' && k === kOf('F'), `F reached / left by ${TRACKS[k]!.id} / ${far}`);
    if (Math.sign(xFar(far)) !== side && far !== 'F') assert.ok(!dep && !arr, `${TRACKS[k]!.id} crosses the F line to ${far}`);
    if (dep) {
      depOk++;
      platDep[k]++;
    }
    if (arr) {
      arrOk++;
      platArr[k]++;
      arrBy.set(far, (arrBy.get(far) ?? 0) + 1);
    }
  }
}
for (const k of plat) assert.ok(platDep[k] >= 1 && platArr[k] >= 1, `platform ${TRACKS[k]!.id}: ${platDep[k]} departures, ${platArr[k]} arrival origins`);
for (const far of network.farPaths) if (far !== 'G') assert.ok((arrBy.get(far) ?? 0) >= 1, `far end ${far} reaches no platform`);
const yardOut = plat.filter((k) => sidings.some((sd) => tf.shuntInRoute(k, sd, 0)));
const yardIn = plat.filter((k) => sidings.some((sd) => tf.shuntOutRoute(sd, k, 0)));
// the yard lead leaves T1's own lane and the goods line leaves T6's own lead: structurally attached there
const attachedTo = (id: string): string[] => {
  const p0 = g.pathById(id).path.poseAt(0);
  return g.paths.filter((d) => d.id !== id && d.path.project(p0.x, p0.z).d < 1e-3).map((d) => d.id);
};
assert.deepEqual(attachedTo('Y0'), ['T1'], 'yard lead attaches to T1');
assert.deepEqual(attachedTo('G'), ['T6'], 'goods line attaches to T6');
const west = plat.filter((k) => TRACKS[k]!.centerX < 0 && k !== kOf('F'));
assert.ok(yardOut.includes(kOf('T1')) && yardOut.every((k) => west.includes(k)), `yard shunt-in from ${yardOut.map((k) => TRACKS[k]!.id)}`);
assert.ok(yardIn.includes(kOf('T1')) && yardIn.every((k) => west.includes(k)), `yard shunt-out to ${yardIn.map((k) => TRACKS[k]!.id)}`);
for (const sd of sidings) assert.ok(tf.shuntInRoute(kOf('T1'), sd, 0) && tf.shuntOutRoute(sd, kOf('T1'), 0), `siding ${sd} unreachable from T1`);
{
  const G = g.pathById('G').path;
  for (let s = 0; s <= G.length; s += 1) assert.ok(G.poseAt(s).x >= 12, `G comes west of x = 12 at s=${s}`);
}
console.log(`     departures ${depOk}, arrivals ${arrOk} over ${TRACKS.length} platforms x ${network.farPaths.length} far ends (${network.farPaths.join(', ')})`);
console.log(`     per platform dep/arr: ${plat.map((k) => `${TRACKS[k]!.id} ${platDep[k]}/${platArr[k]}`).join(', ')}; yard from ${yardOut.map((k) => TRACKS[k]!.id).join(',')}`);
ok('every platform reaches a far end; halves never cross the F line; F only to / from its own far end; G only from T6 (never west of x 12); yard lead only off T1 (west half only)');

const cross = g.nodes.filter((x) => x.kind === 'crossing').length;
const tOut = g.nodes.filter((x) => x.kind === 'turnout').length;
console.log(`     paths ${g.paths.length}, nodes ${g.nodes.length}, edges ${g.edges.length}, turnouts ${tOut}, flat diamonds ${cross}, overpasses ${network.overpasses.length}, gantries ${network.gantries.length}, signals ${network.signals.length}`);
console.log('GRAPH TEST PASS');
