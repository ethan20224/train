// Fetch CC0 Poly Haven 2k texture sets into public/textures/<out>/{diff,nor,arm}.jpg
// usage: node scripts/metro/fetch-textures.mjs <polyhavenId>[=<outName>] ...   (default outName = cand-<id>)
// diff = Diffuse, nor = nor_gl (OpenGL, what three.js expects), arm = provided 'arm' (R AO, G rough, B metal).
// If a set has no 'arm', Rough + AO are downloaded to a scratch dir and packed with Blender (scripts/metro/pack_arm.py).
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BLENDER = process.env.BLENDER || '/Applications/Blender.app/Contents/MacOS/Blender';
const RES = '2k';

async function get(url, dest) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
}

async function fetchSet(id, name) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const pick = (k) => files[k]?.[RES]?.jpg?.url;
  const dir = path.join(root, 'public', 'textures', name);
  mkdirSync(dir, { recursive: true });
  if (!pick('Diffuse') || !pick('nor_gl')) throw new Error(`${id}: missing Diffuse/nor_gl at ${RES}`);
  await get(pick('Diffuse'), path.join(dir, 'diff.jpg'));
  await get(pick('nor_gl'), path.join(dir, 'nor.jpg'));
  if (pick('arm')) {
    await get(pick('arm'), path.join(dir, 'arm.jpg'));
  } else if (pick('Rough')) {
    const tmp = path.join(dir, '_src');
    mkdirSync(tmp, { recursive: true });
    await get(pick('Rough'), path.join(tmp, 'rough.jpg'));
    if (pick('AO')) await get(pick('AO'), path.join(tmp, 'ao.jpg'));
    const r = spawnSync(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '--python',
      path.join(root, 'scripts', 'metro', 'pack_arm.py'), '--', '--dir', dir], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`${id}: arm packing failed`);
  } else throw new Error(`${id}: no arm and no Rough`);
  console.log(`ok ${id} -> public/textures/${name}`);
}

const args = process.argv.slice(2);
if (!args.length) { console.error('usage: node scripts/metro/fetch-textures.mjs <id>[=<name>] ...'); process.exit(1); }
for (const a of args) {
  const [id, n] = a.split('=');
  const name = n || `cand-${id}`;
  if (!/^[a-z0-9_]+$/.test(id)) throw new Error(`bad id ${id}`);
  await fetchSet(id, name).catch((e) => { console.error('FAIL', e.message); process.exitCode = 1; });
}
