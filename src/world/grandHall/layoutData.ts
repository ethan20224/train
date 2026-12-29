/**
 * Pure-data layout for the Restored Grandeur Grand Hall dressing (zero three.js imports so
 * Node scripts like `scripts/nav-test.ts` import it cleanly via `src/obstacles.ts`).
 *
 * Convention: glTF +Y up, asset front faces +Z; `yaw` rotates about +Y (radians).
 * `y` is the resting surface height (defaults to `level` when omitted).
 */

export type GrandAssetId =
  | 'hall:balcony_bench'
  | 'hall:telescope'
  | 'hall:console_table'
  | 'hall:bay_urn'
  | 'hall:palm_urn'
  | 'hall:waiting_bench'
  | 'hall:grand_couch'
  | 'hall:writing_desk'
  | 'hall:directory_totem'
  | 'hall:timetable_lectern'
  | 'hall:luggage_cluster'
  | 'hall:porter_trolley'
  | 'hall:floral_vase'
  | 'hall:cafe_terrace'
  | 'lounge:marquee_sign'
  | 'lounge:velvet_stanchion_run'
  | 'lounge:valet_podium'
  | 'lounge:valet_stand'
  | 'lounge:checkin_desk'
  | 'lounge:reception_credenza'
  | 'lounge:cloak_alcove'
  | 'lounge:champagne_console'
  | 'lounge:foyer_centerpiece';

export interface GrandPlacement {
  readonly asset: GrandAssetId;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Navigation level height (0 = concourse floor, 6 = balcony deck). */
  readonly level: number;
  /** Visual resting surface Y when elevated above `level` (e.g. concierge counter top at 1.05). */
  readonly y?: number;
}

export interface GrandObstacle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly level: number;
}

const PI = Math.PI;
const H = Math.PI / 2;

export const GRAND_PLACEMENTS: readonly GrandPlacement[] = [
  // ── Balcony (y = 6) ────────────────────────────────────────────────────────────────────────
  // Keeps START_POSE (0, 6, 3), lounge doorway [-2.2..2.2, -2..4], and nav-test line x=-20 open.
  { asset: 'hall:balcony_bench', x: -23.6, z: 6.45, yaw: 0, level: 6 },
  { asset: 'hall:balcony_bench', x: -15.4, z: 6.45, yaw: 0, level: 6 },
  { asset: 'hall:balcony_bench', x: 15.4, z: 6.45, yaw: 0, level: 6 },
  { asset: 'hall:balcony_bench', x: 23.6, z: 6.45, yaw: 0, level: 6 },

  { asset: 'hall:telescope', x: -17.8, z: 6.72, yaw: 0, level: 6 },
  { asset: 'hall:telescope', x: 17.8, z: 6.72, yaw: 0, level: 6 },

  { asset: 'hall:console_table', x: -24.0, z: 0.72, yaw: 0, level: 6 },
  { asset: 'hall:console_table', x: -12.0, z: 0.72, yaw: 0, level: 6 },
  { asset: 'hall:console_table', x: 12.0, z: 0.72, yaw: 0, level: 6 },
  { asset: 'hall:console_table', x: 24.0, z: 0.72, yaw: 0, level: 6 },

  { asset: 'hall:bay_urn', x: -4.8, z: 0.95, yaw: 0, level: 6 },
  { asset: 'hall:bay_urn', x: 4.8, z: 0.95, yaw: 0, level: 6 },

  { asset: 'hall:palm_urn', x: -10.8, z: 6.55, yaw: 0.4, level: 6 },
  { asset: 'hall:palm_urn', x: 10.8, z: 6.55, yaw: -0.9, level: 6 },
  { asset: 'hall:palm_urn', x: -28.4, z: 1.45, yaw: 1.1, level: 6 },
  { asset: 'hall:palm_urn', x: 28.4, z: 1.45, yaw: -1.6, level: 6 },

  // ── Main Concourse (y = 0) ─────────────────────────────────────────────────────────────────
  // Aligned cleanly along x = ±18.4 beside the colonnade (|x|=23, opening a grand central nave;
  // clear of nav-test [0,22]->[10,40]->[14,70]->[14,86]->[0,96], Oculus cx=0 cz=74 r=9.6,
  // escalators |x| in [8.4,12] z in [62.5,69.3]).
  { asset: 'hall:waiting_bench', x: -18.4, z: 26.0, yaw: H, level: 0 },
  { asset: 'hall:waiting_bench', x: 18.4, z: 26.0, yaw: H, level: 0 },
  { asset: 'hall:waiting_bench', x: -18.4, z: 50.0, yaw: H, level: 0 },
  { asset: 'hall:waiting_bench', x: 18.4, z: 50.0, yaw: H, level: 0 },

  // Monumental double-sided Chesterfield lobby couches replacing the old mid-floor tables.
  { asset: 'hall:grand_couch', x: -18.4, z: 38.0, yaw: H, level: 0 },
  { asset: 'hall:grand_couch', x: 18.4, z: 38.0, yaw: H, level: 0 },

  // Single-sided writing tables + benches nestled against the outer side walls under the bay-50 windows.
  { asset: 'hall:writing_desk', x: -29.10, z: 50.0, yaw: H, level: 0 },
  { asset: 'hall:writing_desk', x: 29.10, z: 50.0, yaw: -H, level: 0 },

  // Facing ±Z so both north- and south-bound visitors read the glowing double-sided map.
  { asset: 'hall:directory_totem', x: -18.4, z: 74.0, yaw: 0, level: 0 },
  { asset: 'hall:directory_totem', x: 18.4, z: 74.0, yaw: 0, level: 0 },

  { asset: 'hall:timetable_lectern', x: -12.2, z: 11.6, yaw: 0.35, level: 0 },
  { asset: 'hall:timetable_lectern', x: -6.2, z: 90.8, yaw: PI, level: 0 },
  { asset: 'hall:timetable_lectern', x: 6.2, z: 90.8, yaw: PI, level: 0 },

  { asset: 'hall:palm_urn', x: -14.0, z: 20.0, yaw: 0.8, level: 0 },
  { asset: 'hall:palm_urn', x: 14.0, z: 20.0, yaw: -1.2, level: 0 },
  { asset: 'hall:palm_urn', x: -28.3, z: 13.8, yaw: 2.1, level: 0 },
  { asset: 'hall:palm_urn', x: 28.3, z: 13.8, yaw: -0.5, level: 0 },
  { asset: 'hall:palm_urn', x: -12.6, z: 91.5, yaw: 1.5, level: 0 },
  { asset: 'hall:palm_urn', x: 12.6, z: 91.5, yaw: -2.3, level: 0 },
  { asset: 'hall:palm_urn', x: -26.8, z: 91.5, yaw: 0.3, level: 0 },
  { asset: 'hall:palm_urn', x: 26.8, z: 91.5, yaw: 2.7, level: 0 },

  { asset: 'hall:luggage_cluster', x: -18.4, z: 29.4, yaw: 0.3, level: 0 },
  { asset: 'hall:luggage_cluster', x: 18.4, z: 22.6, yaw: -2.6, level: 0 },
  { asset: 'hall:luggage_cluster', x: -18.4, z: 46.6, yaw: 2.2, level: 0 },
  { asset: 'hall:luggage_cluster', x: 18.4, z: 53.4, yaw: -0.5, level: 0 },
  { asset: 'hall:luggage_cluster', x: -27.8, z: 10.6, yaw: 0.4, level: 0 },
  { asset: 'hall:luggage_cluster', x: 26.6, z: 10.6, yaw: -0.5, level: 0 },

  // Replaces the classic procedural trolley in Restored Grandeur, plus a west bay trolley near Booking.
  { asset: 'hall:porter_trolley', x: 13.2, z: 10.8, yaw: -0.22, level: 0 },
  { asset: 'hall:porter_trolley', x: -13.6, z: 16.2, yaw: 0.4, level: 0 },

  // Concierge marble counter centerpieces (y = 1.05; clear of bell x=20.0, ledger x=21.7, lamps x=17.7 & 23.2).
  { asset: 'hall:floral_vase', x: 16.1, z: 10.0, yaw: 0.25, level: 0, y: 1.05 },
  { asset: 'hall:floral_vase', x: 23.8, z: 10.0, yaw: -0.6, level: 0, y: 1.05 },

  // Outside Coffee & Pastries (east wall x=30, shopfront x=27.2, bay z=38); front (-X) faces into the hall.
  { asset: 'hall:cafe_terrace', x: 26.25, z: 38.0, yaw: -H, level: 0 },

  // ── First-Class Lounge Grand Entrance (Balcony outside, always visible) ────────────────────
  // Marquee rests squarely on the carved stone doorway cap shelf (y=11.80) against recess z=-0.55.
  { asset: 'lounge:marquee_sign', x: 0, z: -0.54, yaw: 0, level: 6, y: 11.79 },
  { asset: 'lounge:velvet_stanchion_run', x: -1.82, z: 3.6, yaw: 0, level: 6 },
  { asset: 'lounge:velvet_stanchion_run', x: 1.82, z: 3.6, yaw: 0, level: 6 },
  { asset: 'lounge:valet_podium', x: 2.90, z: 1.25, yaw: -0.28, level: 6 },
  { asset: 'lounge:valet_stand', x: -2.95, z: 1.25, yaw: 0.25, level: 6 },

  // ── First-Class Lounge Reception Foyer (Interior z < -1.5, culled past z = 40) ─────────────
  // Low centerpiece keeps the straight-ahead sightline to chandeliers, piano & windows wide open.
  { asset: 'lounge:foyer_centerpiece', x: 0, z: -6.6, yaw: 0, level: 6 },
  { asset: 'lounge:checkin_desk', x: 5.45, z: -5.75, yaw: -0.40, level: 6 },
  { asset: 'lounge:reception_credenza', x: 6.0, z: -2.32, yaw: PI, level: 6 },
  { asset: 'lounge:cloak_alcove', x: -6.0, z: -2.40, yaw: PI, level: 6 },
  { asset: 'lounge:champagne_console', x: -5.25, z: -5.75, yaw: 0.40, level: 6 },
];

/** Transforms a local offset (lx, lz) by placement yaw into world (x, z). */
function at(p: GrandPlacement, lx: number, lz: number, r: number): GrandObstacle {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, r, level: p.level };
}

function circlesFor(p: GrandPlacement): GrandObstacle[] {
  switch (p.asset) {
    case 'hall:balcony_bench':
      // 3.2 m (X) x 0.88 m (Z)
      return [at(p, -1.16, 0, 0.44), at(p, -0.39, 0, 0.44), at(p, 0.39, 0, 0.44), at(p, 1.16, 0, 0.44)];
    case 'hall:telescope':
      return [at(p, 0, 0, 0.36)];
    case 'hall:console_table':
      // 1.9 m (X) x 0.52 m (Z)
      return [at(p, -0.62, 0, 0.28), at(p, 0, 0, 0.28), at(p, 0.62, 0, 0.28)];
    case 'hall:bay_urn':
      // base 0.44 x 0.44 m
      return [at(p, 0, 0, 0.30)];
    case 'hall:palm_urn':
      // base 0.62 x 0.62 m
      return [at(p, 0, 0, 0.40)];
    case 'hall:waiting_bench':
      // 5.0 m (X) x 1.72 m (Z)
      return [
        at(p, -1.75, 0, 0.82),
        at(p, -0.88, 0, 0.82),
        at(p, 0, 0, 0.82),
        at(p, 0.88, 0, 0.82),
        at(p, 1.75, 0, 0.82),
      ];
    case 'hall:grand_couch':
      // Double-sided Chesterfield lobby couch (4.4 m long x 1.88 m deep)
      return [
        at(p, -1.48, 0, 0.88),
        at(p, -0.50, 0, 0.88),
        at(p, 0.50, 0, 0.88),
        at(p, 1.48, 0, 0.88),
      ];
    case 'hall:writing_desk':
      // Single-sided wall desk (2.40 m W x 0.72 m D, back at -0.36) + bench (1.85 m W, front to +0.88)
      return [
        at(p, -0.78, 0.0, 0.42),
        at(p, 0.0, 0.0, 0.42),
        at(p, 0.78, 0.0, 0.42),
        at(p, -0.58, 0.60, 0.30),
        at(p, 0.0, 0.60, 0.30),
        at(p, 0.58, 0.60, 0.30),
      ];
    case 'hall:directory_totem':
      // 1.15 m (X) x 0.54 m (Z)
      return [at(p, -0.32, 0, 0.32), at(p, 0.32, 0, 0.32)];
    case 'hall:timetable_lectern':
      // 0.78 m (X) x 0.56 m (Z)
      return [at(p, -0.18, 0, 0.30), at(p, 0.18, 0, 0.30)];
    case 'hall:luggage_cluster':
      // ~1.35 m x 0.95 m
      return [at(p, -0.32, 0, 0.42), at(p, 0.32, 0, 0.42)];
    case 'hall:porter_trolley':
      // 1.24 m (X) x 0.68 m (Z)
      return [at(p, -0.30, 0, 0.40), at(p, 0.30, 0, 0.40)];
    case 'hall:floral_vase':
      // sits on top of the Concierge counter (already blocked by hotelObstacles)
      return [];
    case 'hall:cafe_terrace': {
      // 6.6 m (X) x 1.55 m (Z), front rail at lz=+0.76 with 1.5 m central entry opening
      const out: GrandObstacle[] = [];
      for (const lx of [-2.85, -2.15, -1.45, -1.05, 1.05, 1.45, 2.15, 2.85]) {
        out.push(at(p, lx, 0.15, 0.58));
      }
      // Side returns close the terrace ends neatly
      out.push(at(p, -2.95, -0.35, 0.42), at(p, 2.95, -0.35, 0.42));
      return out;
    }
    case 'lounge:marquee_sign':
      return [];
    case 'lounge:velvet_stanchion_run':
      return [
        at(p, 0, -2.0, 0.22),
        at(p, 0, -1.0, 0.20),
        at(p, 0, 0.0, 0.22),
        at(p, 0, 1.0, 0.20),
        at(p, 0, 2.0, 0.22),
      ];
    case 'lounge:valet_podium':
      return [at(p, -0.18, 0, 0.30), at(p, 0.18, 0, 0.30)];
    case 'lounge:valet_stand':
      return [at(p, -0.24, 0, 0.30), at(p, 0.24, 0, 0.30)];
    case 'lounge:foyer_centerpiece':
      return [at(p, 0, 0, 0.84)];
    case 'lounge:checkin_desk':
      return [
        at(p, -1.08, 0.05, 0.46),
        at(p, -0.36, 0.08, 0.48),
        at(p, 0.36, 0.08, 0.48),
        at(p, 1.08, 0.05, 0.46),
      ];
    case 'lounge:reception_credenza':
      return [
        at(p, -1.05, 0, 0.28),
        at(p, -0.35, 0, 0.28),
        at(p, 0.35, 0, 0.28),
        at(p, 1.05, 0, 0.28),
      ];
    case 'lounge:cloak_alcove':
      return [
        at(p, -1.0, 0, 0.35),
        at(p, -0.34, 0, 0.35),
        at(p, 0.34, 0, 0.35),
        at(p, 1.0, 0, 0.35),
      ];
    case 'lounge:champagne_console':
      return [at(p, -0.52, 0, 0.32), at(p, 0, 0, 0.32), at(p, 0.52, 0, 0.32)];
  }
}

export function grandHallObstacles(): GrandObstacle[] {
  const out: GrandObstacle[] = [];
  for (const p of GRAND_PLACEMENTS) out.push(...circlesFor(p));
  return out;
}
