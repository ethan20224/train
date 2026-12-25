#!/usr/bin/env node
// Builds the scripted soft assets (sofa, maple study) with headless Blender.
//   node scripts/flagship/make-assets.mjs [--blender=/path/to/Blender] [--set=flagship|metro] [--out=build/<set>/assets] [--samples=128] [sofa|tree ...]
// --set=metro builds the metro hero objects (scripts/blender/assets/metro/*.py, built on scripts/blender/metro_kit.py) into build/metro/assets.
// Exit code is non-zero if any Blender run fails or an expected output is missing. Triangle counts are parsed from the
// `TRIS <name> <count>` lines the asset scripts print.
import { spawn } from 'node:child_process';
import { existsSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const defaultBlender = existsSync('/Applications/Blender.app/Contents/MacOS/Blender')
  ? '/Applications/Blender.app/Contents/MacOS/Blender'
  : '/opt/homebrew/bin/blender';
const blender = opt('blender', defaultBlender);
const set = opt('set', 'flagship');
if (!['flagship', 'metro'].includes(set)) {
  console.error(`Unknown --set=${set}. Valid: flagship, metro`);
  process.exit(1);
}
const outDir = resolve(root, opt('out', set === 'metro' ? 'build/metro/assets' : 'build/flagship/assets'));
const samples = opt('samples', '128');
const only = argv.filter((a) => !a.startsWith('--'));
const timeoutMs = Number(opt('timeout-min', '20')) * 60_000;

// Metro hero objects register here (name, script, outputs, tris key) with a triangle limit each; none exist yet.
const METRO_LIMITS = {
  'gate:cabinet': 6000, 'gate:leaf': 500, 'gate:leaf_wide': 500, 'gate:totem': 3000,
  'esc:newel': 8000,
  'rib:a': 3000, 'rib:b': 3000, 'rib:portal_a': 3000, 'rib:portal_b': 3000, 'rib:panel': 2500, 'rib:skirting': 1500,
  'bench:south': 6000,
  'oculus:pedestal_top': 3500, 'oculus:pedestal_bottom': 2500,
  'oculus:screen_blade': 2000, 'oculus:helm': 3500, 'oculus:bench': 4500, 'oculus:rail_rest': 1000, 'oculus:dome_ring': 2000,
};
const METRO_ASSETS = [
  { name: 'gate', script: 'scripts/blender/assets/metro/gate.py', outputs: ['gate.glb'], tris: 'gate:cabinet', trisKeys: ['gate:cabinet', 'gate:leaf', 'gate:leaf_wide', 'gate:totem'] },
  { name: 'newel', script: 'scripts/blender/assets/metro/newel.py', outputs: ['newel.glb'], tris: 'esc:newel' },
  { name: 'rib', script: 'scripts/blender/assets/metro/rib.py', outputs: ['rib.glb'], tris: 'rib:a', trisKeys: ['rib:a', 'rib:b', 'rib:portal_a', 'rib:portal_b', 'rib:panel', 'rib:skirting'] },
  { name: 'bench', script: 'scripts/blender/assets/metro/bench.py', outputs: ['bench.glb'], tris: 'bench:south' },
  { name: 'oculus_controls', script: 'scripts/blender/assets/metro/oculus_controls.py', outputs: ['oculus_controls.glb'], tris: 'oculus:pedestal_top', trisKeys: ['oculus:pedestal_top', 'oculus:pedestal_bottom'] },
  { name: 'oculus_interior', script: 'scripts/blender/assets/metro/oculus_interior.py', outputs: ['oculus_interior.glb'], tris: 'oculus:screen_blade', trisKeys: ['oculus:screen_blade', 'oculus:helm', 'oculus:bench', 'oculus:rail_rest', 'oculus:dome_ring'] },
];
const LIMITS = set === 'metro' ? METRO_LIMITS : { 'asset:sofa': 40000, 'asset:tree': 150000 };
const ALL_ASSETS = set === 'metro' ? METRO_ASSETS : [
  { name: 'sofa', script: 'scripts/blender/assets/sofa.py', outputs: ['sofa.glb', 'sofa-preview.png'], tris: 'asset:sofa' },
  { name: 'tree', script: 'scripts/blender/assets/tree.py', outputs: ['tree.glb', 'tree-preview.png'], tris: 'asset:tree' },
];
const unknown = only.filter((n) => !ALL_ASSETS.some((a) => a.name === n));
if (unknown.length) {
  console.error(`Unknown asset name(s): ${unknown.join(', ')}. Valid: ${ALL_ASSETS.map((a) => a.name).join(', ')}`);
  process.exit(1);
}
const ASSETS = ALL_ASSETS.filter((a) => only.length === 0 || only.includes(a.name));

if (!existsSync(blender)) {
  console.error(`Blender not found at ${blender} (pass --blender=/path/to/Blender)`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

function run(asset) {
  return new Promise((resolveRun) => {
    const t0 = Date.now();
    const args = ['-b', '--factory-startup', '--python-exit-code', '1', '--python', join(root, asset.script), '--', '--out', outDir, '--samples', samples];
    for (const f of asset.outputs) rmSync(join(outDir, f), { force: true });
    const child = spawn(blender, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    const counts = {};
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    const onLine = (line) => {
      const m = /^TRIS (\S+) (\d+)/.exec(line);
      if (m) counts[m[1]] = Number(m[2]);
      process.stdout.write(`[${asset.name}] ${line}\n`);
    };
    for (const stream of [child.stdout, child.stderr]) {
      let buf = '';
      stream.on('data', (d) => {
        buf += d.toString();
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          onLine(buf.slice(0, i));
          buf = buf.slice(i + 1);
        }
      });
      stream.on('end', () => buf && onLine(buf));
    }
    child.on('error', (e) => clearTimeout(timer) || resolveRun({ asset, ok: false, why: `spawn failed: ${e.message}`, counts, sec: 0 }));
    child.on('close', (code) => {
      clearTimeout(timer);
      const sec = (Date.now() - t0) / 1000;
      if (timedOut) return resolveRun({ asset, ok: false, why: `Blender timed out after ${timeoutMs / 60000} min and was killed`, counts, sec });
      if (code !== 0) return resolveRun({ asset, ok: false, why: `Blender exited with code ${code}`, counts, sec });
      const missing = asset.outputs.filter((f) => !existsSync(join(outDir, f)) || statSync(join(outDir, f)).size === 0);
      if (missing.length) return resolveRun({ asset, ok: false, why: `missing outputs: ${missing.join(', ')}`, counts, sec });
      for (const key of asset.trisKeys ?? [asset.tris]) {
        const t = counts[key];
        if (t === undefined) return resolveRun({ asset, ok: false, why: `no "TRIS ${key}" line printed`, counts, sec });
        if (t > LIMITS[key]) return resolveRun({ asset, ok: false, why: `${key}: ${t} triangles exceeds ${LIMITS[key]}`, counts, sec });
      }
      resolveRun({ asset, ok: true, counts, sec });
    });
  });
}

let failed = false;
for (const asset of ASSETS) {
  const r = await run(asset);
  if (!r.ok) {
    failed = true;
    console.error(`FAIL ${asset.name}: ${r.why}`);
  }
  r.asset.result = r;
}
console.log('\n=== make-assets summary ===');
for (const a of ASSETS) {
  const r = a.result;
  const sizes = a.outputs.map((f) => (existsSync(join(outDir, f)) ? `${f} ${(statSync(join(outDir, f)).size / 1024).toFixed(0)} KB` : `${f} MISSING`)).join(', ');
  const tri = (a.trisKeys ?? [a.tris]).map((k) => `${k} ${r.counts[k] ?? '?'}/${LIMITS[k]}`).join(', ');
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${a.name}: ${tri} triangles, ${r.sec.toFixed(0)} s (${sizes})`);
}
process.exit(failed ? 1 : 0);
