/**
 * Pure-data placements & obstacle circles for the Restored Grandeur upstairs platform GLB hero packs.
 * Zero Three.js imports so Node scripts (`scripts/nav-test.ts` via `src/obstacles.ts`) import it cleanly.
 *
 * Coordinate convention: glTF +Y up, asset front faces +Z; `yaw` rotates about +Y (radians).
 *
 * Coordinates matched millimeter-for-millimeter to:
 * - @barriers (#9): Atrium portico chandelier anchors FW [-4.05, 4.95, 296.60], FE [4.05, 4.95, 296.60].
 * - @architecture (#10): `src/world/shed/grandPlatforms/grandData.ts`.
 */

import { FLAGSHIP, FLAGSHIP_DOORS } from '../../../layout';
import type { PlatformBoardTier } from './textures';

export type PlatformAssetId =
  | 'plat:atrium_chandelier'
  | 'plat:atrium_portal_arch'
  | 'plat:guest_portal_arch'
  | 'plat:pavilion_banquette'
  | 'plat:east_timetable_pier'
  | 'plat:belvedere_telescope'
  | 'plat:splitflap_totem'
  | 'plat:planter_island'
  | 'plat:departure_terrace'
  | 'plat:coffee_cart'
  | 'plat:palm_urn'
  | 'plat:olive_urn'
  | 'plat:cypress_urn'
  | 'plat:floral_planter'
  | 'plat:luggage_cart'
  | 'plat:customs_desk'
  | 'plat:heritage_vitrine'
  | 'plat:bollard_lantern'
  | 'plat:porters_booth'
  | 'plat:mail_trolley'
  | 'plat:carriage_marker';

export interface PlatformPlacement {
  readonly asset: PlatformAssetId;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Resting surface Y (defaults to 0 = platform deck). */
  readonly y?: number;
  /** Per-platform live split-flap board tier (`plat:splitflap_totem` only). */
  readonly boardTier?: PlatformBoardTier;
  /** Per-marker carriage enamel plaque label (`plat:carriage_marker` only). */
  readonly carriageLabel?: string;
  /** Leather/velvet theme variant (`plat:pavilion_banquette` only). */
  readonly banquetteTheme?: 'cognac' | 'oxblood';
  /** Timetable panel variant (`plat:east_timetable_pier` only). */
  readonly timetableVariant?: number;
}

export interface PlatformObstacle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly level: number;
}

const PI = Math.PI;
const H = Math.PI / 2;
const ATRIUM_Z = FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!.offset; // 296.6
const GUEST_FWD_Z = FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'guestFwd')!.offset; // 153.6
const GUEST_AFT_Z = FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'guestAft')!.offset; // 496.8
const ROMAN = ['CAR I', 'CAR II', 'CAR III', 'CAR IV', 'CAR V', 'CAR VI'] as const;

/** Exact Atrium portico chandelier anchors (Round 2 #37/#38/#39: freestanding portal at |x| = 4.10). */
export const ATRIUM_CHANDELIER_ANCHORS = {
  FW: [-4.10, 4.95, ATRIUM_Z] as const,
  FE: [4.10, 4.95, ATRIUM_Z] as const,
};

/** Exact pavilion interior acoustic zones matching @architecture (#10) `GRAND_PAVILIONS`. */
export const PLATFORM_PAVILION_ZONES = [
  { id: 'A', xMin: -22.6, xMax: -17.4, zMin: 146, zMax: 168 },
  { id: 'C', xMin: 17.4, xMax: 22.6, zMin: 292, zMax: 314 },
] as const;

const CARRIAGE_ZS = [128, 174, 206, 282, 326, 366] as const;

export const PLATFORM_PLACEMENTS: readonly PlatformPlacement[] = [
  // ── Grand Atrium & Guest Sculpted Ceremonial Portals (@assets-west #40, @barriers #39) ─────
  // 100% symmetric ±X and ±Z: mount at yaw=0 so clear openings run along Z (4.00 m Atrium, 1.60 m guest).
  { asset: 'plat:atrium_portal_arch', x: -4.10, y: 0, z: ATRIUM_Z, yaw: 0 },
  { asset: 'plat:atrium_portal_arch', x: 4.10, y: 0, z: ATRIUM_Z, yaw: 0 },
  { asset: 'plat:guest_portal_arch', x: -3.72, y: 0, z: GUEST_FWD_Z, yaw: 0 },
  { asset: 'plat:guest_portal_arch', x: 3.72, y: 0, z: GUEST_FWD_Z, yaw: 0 },
  { asset: 'plat:guest_portal_arch', x: -3.72, y: 0, z: GUEST_AFT_Z, yaw: 0 },
  { asset: 'plat:guest_portal_arch', x: 3.72, y: 0, z: GUEST_AFT_Z, yaw: 0 },

  // ── Grand Atrium Portal Chandeliers (centered under freestanding arch at |x|=4.10) ─────────
  { asset: 'plat:atrium_chandelier', x: ATRIUM_CHANDELIER_ANCHORS.FW[0], y: ATRIUM_CHANDELIER_ANCHORS.FW[1], z: ATRIUM_CHANDELIER_ANCHORS.FW[2], yaw: 0 },
  { asset: 'plat:atrium_chandelier', x: ATRIUM_CHANDELIER_ANCHORS.FE[0], y: ATRIUM_CHANDELIER_ANCHORS.FE[1], z: ATRIUM_CHANDELIER_ANCHORS.FE[2], yaw: 0 },

  // ── Pavilion Tufted Banquettes (@architecture #38 GRAND_PAVILION_BANQUETTES) ───────────────
  { asset: 'plat:pavilion_banquette', x: -21.84, y: 0, z: 148.75, yaw: H, banquetteTheme: 'cognac' },
  { asset: 'plat:pavilion_banquette', x: -18.16, y: 0, z: 148.75, yaw: -H, banquetteTheme: 'cognac' },
  { asset: 'plat:pavilion_banquette', x: -21.84, y: 0, z: 165.25, yaw: H, banquetteTheme: 'cognac' },
  { asset: 'plat:pavilion_banquette', x: -18.16, y: 0, z: 165.25, yaw: -H, banquetteTheme: 'cognac' },
  { asset: 'plat:pavilion_banquette', x: 18.16, y: 0, z: 294.75, yaw: H, banquetteTheme: 'oxblood' },
  { asset: 'plat:pavilion_banquette', x: 21.84, y: 0, z: 294.75, yaw: -H, banquetteTheme: 'oxblood' },
  { asset: 'plat:pavilion_banquette', x: 18.16, y: 0, z: 311.25, yaw: H, banquetteTheme: 'oxblood' },
  { asset: 'plat:pavilion_banquette', x: 21.84, y: 0, z: 311.25, yaw: -H, banquetteTheme: 'oxblood' },

  // ── Per-Platform Live Split-Flap Departure Totems (@architecture #10) ──────────────────────
  { asset: 'plat:splitflap_totem', x: -20, z: 113.5, yaw: 0, boardTier: 'A' },
  { asset: 'plat:splitflap_totem', x: -7.95, z: 118, yaw: 0, boardTier: 'FW' },
  { asset: 'plat:splitflap_totem', x: 7.95, z: 118, yaw: 0, boardTier: 'FE' },
  { asset: 'plat:splitflap_totem', x: 20, z: 113.5, yaw: 0, boardTier: 'C' },

  // ── Island A (Platforms 1–2 · Sunlit Continental Express) ──────────────────────────────────
  { asset: 'plat:coffee_cart', x: -20, z: 132, yaw: H },
  { asset: 'plat:planter_island', x: -20, z: 192, yaw: 0 },
  { asset: 'plat:planter_island', x: -20, z: 318, yaw: 0 },
  { asset: 'plat:palm_urn', x: -23.3, z: 122.8, yaw: 0.4 },
  { asset: 'plat:palm_urn', x: -16.7, z: 122.8, yaw: -0.9 },
  { asset: 'plat:palm_urn', x: -23.3, z: 174, yaw: 1.1 },
  { asset: 'plat:palm_urn', x: -16.7, z: 174, yaw: -1.4 },
  { asset: 'plat:palm_urn', x: -23.3, z: 306, yaw: 2.0 },
  { asset: 'plat:palm_urn', x: -16.7, z: 306, yaw: -0.6 },
  { asset: 'plat:palm_urn', x: -23.3, z: 366, yaw: 0.8 },
  { asset: 'plat:palm_urn', x: -16.7, z: 366, yaw: -2.1 },
  { asset: 'plat:olive_urn', x: -23.3, z: 138, yaw: 0.5 },
  { asset: 'plat:olive_urn', x: -16.7, z: 138, yaw: -1.2 },
  { asset: 'plat:olive_urn', x: -23.3, z: 210, yaw: 1.7 },
  { asset: 'plat:olive_urn', x: -16.7, z: 210, yaw: -0.4 },
  { asset: 'plat:olive_urn', x: -23.3, z: 330, yaw: 2.3 },
  { asset: 'plat:olive_urn', x: -16.7, z: 330, yaw: -1.5 },
  { asset: 'plat:floral_planter', x: -23.3, z: 127, yaw: H },
  { asset: 'plat:floral_planter', x: -16.7, z: 127, yaw: H },
  { asset: 'plat:floral_planter', x: -23.3, z: 181, yaw: H },
  { asset: 'plat:floral_planter', x: -16.7, z: 181, yaw: H },
  { asset: 'plat:floral_planter', x: -23.3, z: 294, yaw: H },
  { asset: 'plat:floral_planter', x: -16.7, z: 294, yaw: H },
  { asset: 'plat:floral_planter', x: -23.3, z: 326, yaw: H },
  { asset: 'plat:floral_planter', x: -16.7, z: 326, yaw: H },
  { asset: 'plat:floral_planter', x: -23.3, z: 342, yaw: H },
  { asset: 'plat:floral_planter', x: -16.7, z: 342, yaw: H },

  // ── Island FW (Flagship West · The Sun Promenade) ──────────────────────────────────────────
  { asset: 'plat:departure_terrace', x: -8.0, z: 176, yaw: H },
  { asset: 'plat:departure_terrace', x: -8.0, z: 344, yaw: H },
  { asset: 'plat:departure_terrace', x: -8.0, z: 414, yaw: H },
  { asset: 'plat:departure_terrace', x: -8.0, z: 472, yaw: H },
  { asset: 'plat:palm_urn', x: -8.45, z: 134, yaw: 0.5 },
  { asset: 'plat:palm_urn', x: -8.45, z: 198, yaw: -0.8 },
  { asset: 'plat:palm_urn', x: -8.45, z: 326, yaw: 1.7 },
  { asset: 'plat:palm_urn', x: -8.45, z: 388, yaw: -2.1 },
  { asset: 'plat:palm_urn', x: -8.45, z: 450, yaw: 0.9 },
  { asset: 'plat:palm_urn', x: -8.45, z: 514, yaw: -0.6 },
  { asset: 'plat:olive_urn', x: -8.45, z: 162, yaw: 0.3 },
  { asset: 'plat:olive_urn', x: -8.45, z: 224, yaw: -1.2 },
  { asset: 'plat:olive_urn', x: -8.45, z: 440, yaw: 2.0 },
  { asset: 'plat:olive_urn', x: -8.45, z: 488, yaw: -0.9 },
  // FW Belvedere destination (z 526..545)
  { asset: 'plat:cypress_urn', x: -8.65, y: 0.24, z: 532.4, yaw: 0.2 },
  { asset: 'plat:cypress_urn', x: -8.65, y: 0.24, z: 541.4, yaw: -0.5 },
  { asset: 'plat:belvedere_telescope', x: -6.75, y: 0.012, z: 542.6, yaw: 0 },

  // ── Island FE (Flagship East · Porter & Arrival Gallery) ───────────────────────────────────
  // Organic staggered bellman staging (avoids cloned-row look).
  { asset: 'plat:luggage_cart', x: 8.38, z: 144.0, yaw: 0.22 },
  { asset: 'plat:luggage_cart', x: 8.08, z: 315.4, yaw: 0.34 },
  { asset: 'plat:luggage_cart', x: 8.62, z: 319.1, yaw: -0.28 },
  { asset: 'plat:luggage_cart', x: 8.18, z: 323.1, yaw: 0.14 },
  { asset: 'plat:luggage_cart', x: 8.32, z: 486.0, yaw: -0.19 },
  { asset: 'plat:customs_desk', x: 8.45, z: 178, yaw: -H },
  { asset: 'plat:customs_desk', x: 8.45, z: 332, yaw: -H },
  { asset: 'plat:heritage_vitrine', x: 8.45, z: 132, yaw: -H },
  { asset: 'plat:heritage_vitrine', x: 8.45, z: 352, yaw: -H },
  { asset: 'plat:heritage_vitrine', x: 8.45, z: 414, yaw: -H },
  { asset: 'plat:heritage_vitrine', x: 8.45, z: 468, yaw: -H },
  // Low shaded gallery bollard lanterns along FE furniture row
  ...[124, 150, 160, 186, 202, 226, 326, 342, 366, 376, 396, 426, 442, 450, 474, 496, 514, 522].map((z) => ({
    asset: 'plat:bollard_lantern' as const,
    x: 8.85,
    z,
    yaw: 0,
  })),
  // FE Belvedere destination (z 526..545)
  { asset: 'plat:cypress_urn', x: 8.65, y: 0.24, z: 532.4, yaw: -0.3 },
  { asset: 'plat:cypress_urn', x: 8.65, y: 0.24, z: 541.4, yaw: 0.7 },
  { asset: 'plat:belvedere_telescope', x: 6.75, y: 0.012, z: 542.6, yaw: 0 },

  // ── Island C (Platforms 3–4 · Overnight Sleeper & Mail Express) ────────────────────────────
  { asset: 'plat:planter_island', x: 20, z: 136, yaw: 0 },
  { asset: 'plat:planter_island', x: 20, z: 334, yaw: 0 },
  { asset: 'plat:porters_booth', x: 20, z: 162, yaw: PI },
  { asset: 'plat:mail_trolley', x: 22.8, z: 176, yaw: -0.22 },
  { asset: 'plat:mail_trolley', x: 17.3, z: 196, yaw: 0.28 },
  { asset: 'plat:mail_trolley', x: 22.6, z: 342, yaw: -0.18 },
  { asset: 'plat:mail_trolley', x: 17.4, z: 356, yaw: 0.32 },
  // Sleeper carriage-number hanging marker brackets along both edges of C (mounted high; no floor obstacle)
  ...CARRIAGE_ZS.flatMap((z, i) => [
    { asset: 'plat:carriage_marker' as const, x: 16, y: 3.05, z, yaw: H, carriageLabel: ROMAN[i]! },
    { asset: 'plat:carriage_marker' as const, x: 24, y: 3.05, z, yaw: -H, carriageLabel: ROMAN[i]! },
  ]),
];

function at(p: PlatformPlacement, lx: number, lz: number, r: number): PlatformObstacle {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, r, level: 0 };
}

function circlesFor(p: PlatformPlacement): PlatformObstacle[] {
  switch (p.asset) {
    case 'plat:atrium_chandelier':
    case 'plat:atrium_portal_arch':
    case 'plat:guest_portal_arch':
    case 'plat:pavilion_banquette':
    case 'plat:east_timetable_pier':
    case 'plat:carriage_marker':
      return [];
    case 'plat:belvedere_telescope':
      return [at(p, 0, 0, 0.42)];
    case 'plat:splitflap_totem':
      return [at(p, -0.62, 0, 0.34), at(p, 0, 0, 0.34), at(p, 0.62, 0, 0.34)];
    case 'plat:planter_island':
      // 2.46 m W x 3.01 m D (long axis along glTF Z)
      return [
        at(p, 0, -0.82, 0.94),
        at(p, 0, 0, 1.05),
        at(p, 0, 0.82, 0.94),
      ];
    case 'plat:departure_terrace':
      return [at(p, -0.78, 0, 0.56), at(p, 0, 0, 0.58), at(p, 0.78, 0, 0.56)];
    case 'plat:coffee_cart':
      return [at(p, -0.58, 0, 0.54), at(p, 0, 0, 0.54), at(p, 0.58, 0, 0.54)];
    case 'plat:palm_urn':
    case 'plat:olive_urn':
    case 'plat:cypress_urn':
      return [at(p, 0, 0, 0.38)];
    case 'plat:floral_planter':
      return [at(p, -0.42, 0, 0.32), at(p, 0.42, 0, 0.32)];
    case 'plat:luggage_cart':
      return [at(p, -0.35, 0, 0.42), at(p, 0.35, 0, 0.42)];
    case 'plat:customs_desk':
      // 3.377 m total width including flanking steamer trunks (-1.669) and balance scale (+1.708).
      return [
        at(p, -1.26, 0, 0.46),
        at(p, -0.44, 0, 0.48),
        at(p, 0.44, 0, 0.48),
        at(p, 1.26, 0, 0.46),
      ];
    case 'plat:heritage_vitrine':
      return [at(p, -0.56, 0, 0.42), at(p, 0, 0, 0.42), at(p, 0.56, 0, 0.42)];
    case 'plat:bollard_lantern':
      return [at(p, 0, 0, 0.24)];
    case 'plat:porters_booth':
      return [
        at(p, -0.72, -0.42, 0.60),
        at(p, 0, -0.42, 0.60),
        at(p, 0.72, -0.42, 0.60),
        at(p, -0.72, 0.42, 0.60),
        at(p, 0, 0.42, 0.60),
        at(p, 0.72, 0.42, 0.60),
      ];
    case 'plat:mail_trolley':
      return [at(p, -0.46, 0, 0.44), at(p, 0, 0, 0.44), at(p, 0.46, 0, 0.44)];
  }
}

export function grandPlatformDressingObstacles(): PlatformObstacle[] {
  const out: PlatformObstacle[] = [];
  for (const p of PLATFORM_PLACEMENTS) out.push(...circlesFor(p));
  return out;
}
