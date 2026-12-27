// Fingerprint of everything the shelter builds, 60 values: npx tsx scripts/classic-fingerprint.mts [--hall=grand] [--check=scripts/citadel/classic-760edaf.json] [--out=file.json]
// Classic must match the save point before the citadel (scripts/citadel/classic-760edaf.json) after every package. With --hall=grand the wings are
// taken in their builders' own frame, before they are moved east.
(globalThis as any).location = { search: process.argv.includes('--hall=grand') ? '?hall=grand' : '?hall=classic' };
import { createHash } from 'node:crypto'; import fs from 'node:fs';
const calls: string[] = []; let log = '';
const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : (...a: unknown[]) => { log += String(k) + JSON.stringify(a.map((v) => (typeof v === 'object' ? 0 : v))); }), set: (_t, k, v) => { log += String(k) + '=' + (typeof v === 'object' ? 0 : v); return true; } });
(globalThis as any).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
const S = new URL('../src/', import.meta.url).pathname;
const root = process.argv.find((a) => a.startsWith('--src='))?.slice(6) ?? S;
const h = (...b: Array<ArrayBufferView | string>): string => { const x = createHash('sha256'); for (const v of b) typeof v === 'string' ? x.update(v) : x.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); return x.digest('hex').slice(0, 16); };
const J = (o: unknown): string => JSON.stringify(o, (_k, v) => (typeof v === 'function' ? 'fn' : v));
const out: Record<string, string> = {};
const { VILLAGE, shelterRegions, ROOMS, DOORS } = await import(root + 'world/metro/shelter/plan'), { WR, GAPS } = await import(root + 'world/metro/shelter/wings/plan');
const rooms = await import(root + (VILLAGE ? 'world/metro/shelter/lodge' : 'world/metro/shelter/rooms')), { light } = await import(root + 'world/metro/shelter/rooms');
const { buildLocalPiece: buildWingPiece } = await import(root + 'world/metro/shelter/wings/build'), { WING_PIECES } = await import(root + 'world/metro/shelter/wings/pieceList');
const M = await import(root + 'layoutMetro'), NAV = await import(root + 'player/navigation'), P = await import(root + 'core/presets');
out.layout = h(J({ s: M.SHELTER, t: M.TOWER, w: M.WINGS, seal: M.SEAL })); out.regions = h(J(shelterRegions())); out.nav = h(J(NAV.walkableRegions)); out.plan = h(J({ ROOMS, DOORS, WR, GAPS }));
const { VOLUME_GLSL } = await import(root + 'world/metro/shelter/volume'), L = await import(root + 'world/metro/shelter/light'); out.volumeGlsl = h(VOLUME_GLSL);
{ const rig = L.createRig('x', [], { env: null, ambient: [0, 0, 0] }); const THREE = await import('three'); const s: any = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; rig.material.onBeforeCompile(s, null as any); out.shader = h(s.vertexShader, s.fragmentShader); out.shaderKey = rig.material.customProgramCacheKey(); }
const one = (id: string, p: any): void => { log += ''; const g = [p.room, ...(p.print ? [p.print] : []), ...p.many.map((m: any) => m.geo)].flatMap((q: any) => Object.values(q)) as ArrayBufferView[]; out[id] = h(...g, ...p.many.flatMap((m: any) => [m.name, m.matrices, m.colors]), J(p.lamps), J(p.mood ?? 0), log); log = ''; };
for (const id of rooms.PIECE_IDS) one(id, rooms.packPiece(rooms.buildPiece(id)));
for (const id of Object.values(WING_PIECES).flat() as string[]) one(id, buildWingPiece(id));
for (const id of ['airlock', 'laneD']) { const v = light(rooms.packPiece(rooms.buildPiece(id))).volume; out[`volume.${id}`] = v ? h(v.data, J(v.size)) : 'none'; log = ''; }
const names = (P.PRESET_NAMES as readonly string[]).filter((n: string) => /^(shelter|tower|wing|seal)/.test(n)); out.presets = h(J(names.map((n: string) => { try { return (P as any).presetView ? (P as any).presetView(n) : n; } catch { return n; } })));
const arg = (n: string): string | undefined => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3), file = arg('out'), check = VILLAGE ? arg('check') : arg('check') ?? new URL('./citadel/classic-760edaf.json', import.meta.url).pathname;
if (file) fs.writeFileSync(file, JSON.stringify(out, null, 1));
if (check) { const was = JSON.parse(fs.readFileSync(check, 'utf8')) as Record<string, string>, ids = [...new Set([...Object.keys(was), ...Object.keys(out)])], off = ids.filter((k) => was[k] !== out[k]); console.log(`${VILLAGE ? 'Restored' : 'Classic'}: ${ids.length - off.length} of ${ids.length} fingerprints match${off.length ? `; different: ${off.join(' ')}` : ''}`); process.exit(off.length && !VILLAGE ? 1 : 0); }
export {};
