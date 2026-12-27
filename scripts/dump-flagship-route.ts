// Prints the Flagship boarding / Promenade walk waypoints (world x, z) as JSON for scripts/walk-test.mjs.
import { FLAGSHIP } from '../src/layout';
import { PROMENADE } from '../src/flagship/interior/promenade';
import { IX } from '../src/flagship/interior/section';
import { atriumStairPath } from '../src/flagship/interior/sections/atrium';

const OZ = FLAGSHIP.noseZ;
const cx = PROMENADE.centreX;
const st = atriumStairPath();
const sG = (st.sLand0 + st.sLand1) / 2;
const at = (s: number): [number, number] => { const [x, z] = st.at(s).p; return [x, z + OZ]; };
const gate = at(sG);
console.log(JSON.stringify({
  portalZ: OZ + 185.6,
  // from the portal's axis round the compass to the first step, then the ribbon's centre line to the Deck-2 landing
  stair: [[1.2, OZ + 184.7], at(-0.7), ...Array.from({ length: Math.ceil(sG / 0.8) }, (_, k) => at(Math.min(sG, (k + 1) * 0.8)))],
  deck2Y: FLAGSHIP.deckFloorAboveRail[1] - FLAGSHIP.deckFloorAboveRail[0],
  toNose: [gate, [cx, gate[1]], [cx, 11.2 + OZ]],
  toTail: [[cx, IX.sternEndZ - 0.45 + OZ]],
}));
