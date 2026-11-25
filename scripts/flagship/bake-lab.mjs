#!/usr/bin/env node
// Headless Blender bake of the Flagship lab room (phase 0 spike).
//   node scripts/flagship/make-assets.mjs && node scripts/flagship/bake-lab.mjs [--blender=/path/to/Blender] [--samples=256] [--atlas=2048]
// Needs the dev server on http://localhost:5173 (the skeleton and station occluders are exported from the running page).
// Everything is built in build/flagship/lab/work-<timestamp>/ and only moved into public/flagship/lab/ when every step
// has passed; on any failure the process exits non-zero and public/ is untouched.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareGltfJson, parseGlbJson } from './glb-compare.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const blender = opt('blender', '/Applications/Blender.app/Contents/MacOS/Blender');
const samples = Number(opt('samples', '256'));
const atlas = Number(opt('atlas', '2048'));
// Colour-balance probe: `--probe [--lights=sun,sky,lamps,cove]` runs only the Blender bake (publishes nothing, keeps the work dir) and prints the atlas stats.
const probe = argv.includes('--probe');
const lights = opt('lights', '');
const BASE = 'http://localhost:5173';
const assetsDir = join(root, 'build/flagship/assets');
const labDir = join(root, 'build/flagship/lab');
const work = join(labDir, `work-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const publicLab = join(root, 'public/flagship/lab');
const TOL = 1e-4;

class Fail extends Error {}
const fail = (msg) => {
  throw new Fail(msg);
};
const kb = (p) => `${(statSync(p).size / 1024).toFixed(0)} KB`;
const step = (msg) => console.log(`\n== ${msg}`);

function which(cmd) {
  const r = spawnSync('which', [cmd], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

function preflight() {
  if (!Number.isInteger(samples) || samples < 1) fail(`--samples must be a positive integer (got ${opt('samples')})`);
  if (!Number.isInteger(atlas) || atlas < 256 || atlas > 8192) fail(`--atlas must be an integer between 256 and 8192 (got ${opt('atlas')})`);
  if (!existsSync(blender)) fail(`Blender not found at ${blender} (pass --blender=/path/to/Blender)`);
  for (const f of ['sofa.glb', 'tree.glb']) {
    if (!existsSync(join(assetsDir, f))) fail(`${join(assetsDir, f)} is missing; run node scripts/flagship/make-assets.mjs first`);
  }
  if (!which('basisu')) fail('basisu not found on PATH (brew install basisu)');
  if (!existsSync('/usr/bin/time')) fail('/usr/bin/time not found');
}

async function requireDevServer() {
  try {
    const res = await fetch(BASE, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) fail(`dev server answered ${res.status} at ${BASE}`);
  } catch (e) {
    if (e instanceof Fail) throw e;
    fail(`dev server is not running at ${BASE} (start it with npm run dev): ${e.message}`);
  }
}

async function exportFromPage() {
  const { launch, open } = await import('../lib.mjs');
  const browser = await launch();
  try {
    const { page, errors } = await open(browser, 'cam=labroom&labraw=1&autostart=1', { noHmr: true });
    const hasHook = await page.evaluate(() => Boolean(window.__flagshipLab));
    if (!hasHook) fail('window.__flagshipLab is missing on the page (is ?cam=labroom&autostart=1 supported by this build?)');
    const skeleton = await page.evaluate(() => window.__flagshipLab.exportGLB());
    const anchors = await page.evaluate(() => window.__flagshipLab.anchors());
    const context = await page.evaluate(() => window.__flagshipLab.exportContextGLB());
    if (errors.length) console.warn(`page errors during export:\n${errors.join('\n')}`);
    writeFileSync(join(work, 'skeleton.glb'), Buffer.from(skeleton, 'base64'));
    writeFileSync(join(work, 'context.glb'), Buffer.from(context, 'base64'));
    writeFileSync(join(work, 'anchors.json'), JSON.stringify(anchors, null, 1));
    return anchors;
  } finally {
    await browser.close();
  }
}

function runBlender() {
  return new Promise((resolveRun) => {
    const args = [
      '-l', blender, '-b', '--factory-startup', '--python-exit-code', '1', '--python', join(root, 'scripts/blender/bake_lab.py'), '--',
      '--skeleton', join(work, 'skeleton.glb'), '--context', join(work, 'context.glb'), '--anchors', join(work, 'anchors.json'),
      '--assets', assetsDir, '--out', join(work, 'bake'), '--samples', String(samples), '--atlas', String(atlas),
      ...(lights ? ['--lights', lights] : []),
    ];
    // Blender 5.2 Cycles on Metal aborts (NSURL nil string in MetalKernelPipeline::compile) when it tries to create a
    // kernel binary archive on this machine; disabling the archive is the workaround.
    const env = { ...process.env, CYCLES_METAL_DISABLE_BINARY_ARCHIVES: '1' };
    const child = spawn('/usr/bin/time', args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let timeText = '';
    const lines = [];
    const handle = (stream, isErr) => {
      let buf = '';
      stream.on('data', (d) => {
        buf += d.toString();
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          lines.push(line);
          if (isErr && /^\s*[\d.]+ real|maximum resident|peak memory/.test(line)) timeText += `${line}\n`;
          if (line.startsWith('[bake]') || /error|Traceback|WARNING: baking on CPU/i.test(line)) console.log(line);
        }
      });
    };
    handle(child.stdout, false);
    handle(child.stderr, true);
    child.on('error', (e) => resolveRun({ code: -1, why: `spawn failed: ${e.message}`, timeText, lines }));
    child.on('close', (code) => resolveRun({ code, timeText, lines }));
  });
}

function parseTime(text) {
  const real = /([\d.]+)\s+real/.exec(text);
  const rss = /(\d+)\s+maximum resident set size/.exec(text);
  if (!real || !rss) fail(`could not parse /usr/bin/time -l output:\n${text}`);
  return { seconds: Number(real[1]), maxRssMB: Math.round(Number(rss[1]) / (1024 * 1024)) };
}

/** Reads a float32 accessor (no byte stride handling beyond tight packing) from a GLB. */
function readFloatAccessor(buf, gltf, index) {
  const acc = gltf.accessors[index];
  if (acc.componentType !== 5126) fail(`accessor ${index} is not float32 (componentType ${acc.componentType})`);
  const bv = gltf.bufferViews[acc.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const binStart = 20 + buf.readUInt32LE(12) + 8;
  const off = binStart + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride && bv.byteStride !== comps * 4 ? bv.byteStride : comps * 4;
  const out = new Float32Array(acc.count * comps);
  for (let i = 0; i < acc.count; i++) for (let c = 0; c < comps; c++) out[i * comps + c] = buf.readFloatLE(off + i * stride + c * 4);
  return { data: out, comps };
}

function verifyRoom(roomPath, skeletonGltf) {
  const buf = readFileSync(roomPath);
  const gltf = parseGlbJson(buf);
  const problems = compareGltfJson(skeletonGltf, gltf, TOL);
  const info = { colorMax: 0, vertexMeshes: 0, lightmapMeshes: 0 };
  const tagOf = new Map(skeletonGltf.nodes.filter((n) => n.mesh !== undefined).map((n) => [n.name, n.extras]));
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    const want = tagOf.get(node.name);
    if (!want) continue;
    if (JSON.stringify(node.extras) !== JSON.stringify(want)) problems.push(`${node.name}: extras changed (${JSON.stringify(want)} -> ${JSON.stringify(node.extras)})`);
    for (const p of gltf.meshes[node.mesh].primitives) {
      if (want.bake === 'lightmap') {
        info.lightmapMeshes++;
        if (p.attributes.TEXCOORD_1 === undefined) problems.push(`${node.name}: no TEXCOORD_1 (lightmap UVs)`);
        if (p.attributes.TEXCOORD_0 === undefined) problems.push(`${node.name}: TEXCOORD_0 lost`);
        if (p.attributes.TEXCOORD_1 !== undefined) {
          const { data } = readFloatAccessor(buf, gltf, p.attributes.TEXCOORD_1);
          for (const v of data) if (!(v >= 0 && v <= 1)) { problems.push(`${node.name}: lightmap UV ${v} outside [0,1]`); break; }
        }
      } else {
        info.vertexMeshes++;
        const ci = p.attributes.COLOR_0;
        if (ci === undefined) { problems.push(`${node.name}: no COLOR_0 (baked irradiance)`); continue; }
        const { data } = readFloatAccessor(buf, gltf, ci);
        let max = 0;
        for (const v of data) { if (!Number.isFinite(v) || v < 0) problems.push(`${node.name}: bad COLOR_0 value ${v}`); if (v > max) max = v; }
        info.colorMax = Math.max(info.colorMax, max);
      }
    }
  }
  return { problems, info };
}

function verifyAsset(path, name) {
  const buf = readFileSync(path);
  const gltf = parseGlbJson(buf);
  const orig = parseGlbJson(readFileSync(join(assetsDir, `${name}.glb`)));
  const problems = compareGltfJson(orig, gltf, TOL);
  let colorMax = 0;
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    for (const p of gltf.meshes[node.mesh].primitives) {
      if (p.attributes.COLOR_0 === undefined) { problems.push(`${node.name}: no COLOR_0`); continue; }
      const { data } = readFloatAccessor(buf, gltf, p.attributes.COLOR_0);
      for (const v of data) { if (!Number.isFinite(v) || v < 0) problems.push(`${node.name}: bad COLOR_0 value ${v}`); if (v > colorMax) colorMax = v; }
    }
  }
  return { problems, colorMax };
}

function run(cmd, args, label) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) fail(`${label} failed (exit ${r.status}):\n${(r.stdout || '').split('\n').slice(-15).join('\n')}\n${r.stderr || ''}`);
  console.log(`${label}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return r.stdout;
}

function publish(stage) {
  mkdirSync(dirname(publicLab), { recursive: true });
  const tmp = `${publicLab}.tmp-${process.pid}`;
  const old = `${publicLab}.old-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  for (const f of ['room.glb', 'lightmap.ktx2', 'lightmap-ldr.ktx2', 'sofa.glb', 'tree.glb', 'manifest.json']) copyFileSync(join(stage, f), join(tmp, f));
  if (existsSync(publicLab)) renameSync(publicLab, old);
  try {
    renameSync(tmp, publicLab);
  } catch (e) {
    if (existsSync(old)) renameSync(old, publicLab);
    throw e;
  }
  rmSync(old, { recursive: true, force: true });
  const basisSrc = join(root, 'node_modules/three/examples/jsm/libs/basis');
  mkdirSync(join(root, 'public/basis'), { recursive: true });
  for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) copyFileSync(join(basisSrc, f), join(root, 'public/basis', f));
}

async function main() {
  preflight();
  await requireDevServer();
  mkdirSync(join(work, 'bake'), { recursive: true });

  step('export skeleton, context and anchors from the running page');
  await exportFromPage();
  console.log(`skeleton.glb ${kb(join(work, 'skeleton.glb'))}, context.glb ${kb(join(work, 'context.glb'))}`);

  step(`Blender bake (${samples} samples, atlas ${atlas}, ${blender})`);
  const res = await runBlender();
  if (res.code !== 0) fail(`Blender exited with code ${res.code}${res.why ? ` (${res.why})` : ''}\n${res.lines.slice(-25).join('\n')}`);
  const { seconds, maxRssMB } = parseTime(res.timeText);
  const bakeDir = join(work, 'bake');
  for (const f of ['room.glb', 'sofa.glb', 'tree.glb', 'lightmap.exr', 'lightmap-ldr.png', 'bake.json']) {
    if (!existsSync(join(bakeDir, f)) || statSync(join(bakeDir, f)).size === 0) fail(`Blender did not produce ${f}`);
  }
  const bake = JSON.parse(readFileSync(join(bakeDir, 'bake.json'), 'utf8'));
  const st = bake.atlasStats;
  const rb = (v) => v.map((x) => x.toFixed(4)).join(', ');
  console.log(`atlas stats: lumMean ${st.lumMean.toFixed(4)}, p50 ${st.lumP50.toFixed(4)}, rgbMean [${rb(st.rgbMean)}], rgbP50 [${rb(st.rgbP50)}] (lights: ${lights || 'all'})`);
  if (probe) {
    console.log(`probe only: nothing published; bake outputs in ${bakeDir}`);
    return;
  }

  step('verify the round trip');
  const skeletonGltf = parseGlbJson(readFileSync(join(work, 'skeleton.glb')));
  const room = verifyRoom(join(bakeDir, 'room.glb'), skeletonGltf);
  const sofa = verifyAsset(join(bakeDir, 'sofa.glb'), 'sofa');
  const tree = verifyAsset(join(bakeDir, 'tree.glb'), 'tree');
  const problems = [...room.problems, ...sofa.problems.map((p) => `sofa: ${p}`), ...tree.problems.map((p) => `tree: ${p}`)];
  if (problems.length) fail(`bake output does not match the inputs:\n  ${problems.join('\n  ')}`);
  console.log(`room.glb matches the skeleton (${room.info.lightmapMeshes} lightmap meshes with TEXCOORD_1, ${room.info.vertexMeshes} vertex meshes with COLOR_0, max COLOR_0 ${room.info.colorMax.toFixed(2)}); sofa/tree match their assets`);

  step('basisu: KTX2 encodes');
  run('basisu', ['-hdr', '-uastc_level', '3', '-output_file', join(bakeDir, 'lightmap.ktx2'), join(bakeDir, 'lightmap.exr')], 'HDR (UASTC HDR 4x4, effort 3, no mips)');
  run('basisu', ['-uastc', '-uastc_level', '3', '-linear', '-output_file', join(bakeDir, 'lightmap-ldr.ktx2'), join(bakeDir, 'lightmap-ldr.png')], 'LDR (UASTC LDR 4x4, effort 3, linear, no mips)');
  const info = run('basisu', ['-info', join(bakeDir, 'lightmap.ktx2')], 'basisu -info (HDR)');
  if (!/UASTC_HDR_4x4/.test(info)) fail(`lightmap.ktx2 is not a UASTC HDR texture:\n${info}`);

  step('assemble');
  const stage = join(work, 'stage');
  mkdirSync(stage, { recursive: true });
  for (const f of ['room.glb', 'sofa.glb', 'tree.glb', 'lightmap.ktx2', 'lightmap-ldr.ktx2']) copyFileSync(join(bakeDir, f), join(stage, f));
  const manifest = {
    lightmap: 'lightmap.ktx2',
    lightmapLdr: 'lightmap-ldr.ktx2',
    ldrScale: bake.ldrScale,
    atlasSize: atlas,
    samples,
    vertexSamples: bake.vertexSamples,
    bakeSeconds: Math.round(seconds),
    maxRssMB,
    bakedAt: new Date().toISOString(),
    // COLOR_0 is exported as float32 and is not clamped, so no scale is needed; kept explicit for the runtime
    vertexScale: 1,
    device: bake.device,
    denoised: true,
  };
  writeFileSync(join(stage, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  publish(stage);

  step('summary');
  console.log(`bake: ${Math.round(seconds)} s wall (Blender internal bake ${bake.bakeSecondsInternal.toFixed(0)} s), max RSS ${maxRssMB} MB, device ${bake.device}`);
  console.log(`atlas ${atlas}x${atlas}, ${samples} samples, ldrScale ${bake.ldrScale.toFixed(4)}, atlas coverage ${(bake.atlasCoverage * 100).toFixed(1)}%`);
  for (const f of ['room.glb', 'lightmap.ktx2', 'lightmap-ldr.ktx2', 'sofa.glb', 'tree.glb', 'manifest.json']) console.log(`  public/flagship/lab/${f}  ${kb(join(publicLab, f))}`);
  console.log(`  preview (not shipped): ${join(bakeDir, 'lightmap-preview.png')}`);
}

try {
  await main();
} catch (e) {
  console.error(`\nbake-lab FAILED: ${e instanceof Fail ? e.message : e.stack || e}`);
  console.error(`nothing was written to public/flagship/lab${existsSync(work) ? ` (work dir kept: ${work})` : ''}`);
  process.exit(1);
}
