import * as THREE from 'three';
import {
  PLATFORM_END,
  FLAGSHIP,
  FLAGSHIP_DOORS,
  DISC,
  SHOPS,
  ARCHES,
  BOOKING_OFFICE,
  CONCIERGE,
  CONCOURSE,
  FOOTBRIDGE,
  HALCYON,
  LANDINGS,
  MAP_WALL,
  MERIDIAN,
  OCULUS,
  SKY,
  THRESHOLD,
  VESPER,
  SHELTER,
  FUNICULAR,
  GATES,
  LOUNGE_ROOM,
  ISLANDS,
  KIOSK,
  PLAYER,
  RAIL,
  SHED,
  STAIR,
  START_POSE,
  TRACKS,
  flagshipDeckY,
  type Vec3,
} from '../layout';
import { TOWER, WINGS, BATHS, BOARDWALK, CAVERN_SHELL, FUNICULAR_RAIL_LEN, FUNICULAR_TRAVEL, HALL_VALIDATOR, STREAM, funicularPose, funicularRail, halcyonPoint } from '../layoutMetro';
import { boardwalkPlan } from '../metro/walks';
import { bayPoint, floorY } from '../world/metro/shelter/tower/plan';
import { DAY_VIEWS } from '../world/metro/shelter/daylight/views';
import { DEEP_VIEWS } from '../world/metro/shelter/deepSec/views';
import { LOCK_VIEWS } from '../world/metro/shelter/greatLock/views';
import { LIFE_VIEWS } from '../world/metro/shelter/lifePlant/views';
import { DISTRICT_VIEWS } from '../world/metro/shelter/lodge/views';
import { STORE_VIEWS } from '../world/metro/shelter/store/views';
import { CAVE_VIEWS } from '../world/metro/shelter/undercroft/views';
import { WING_SHIFT } from '../world/metro/shelter/wings/plan';
import { LAB } from '../flagship/lab/labRoom';

/**
 * Camera presets for `?cam=<name>` (fixed camera, no pointer lock). All coordinates derive from layout.ts.
 * Each is a deliberate composition, see `intent`. Camera is placed at `position` and looks at `target`.
 */

export const PRESET_NAMES = [
  'balcony',
  'concourse',
  'kiosk',
  'window',
  'arches',
  'platform',
  'shed',
  'haze',
  'lounge',
  'loungedoor',
  'booking',
  'concierge',
  'gates',
  'bridge',
  'bridgedeck',
  'platformend',
  'boarding',
  'flagshipend',
  'flagshipbow',
  'flagshipbow34',
  'flagshipside',
  'flagshipportal',
  'flagshipdoor',
  'flagshipnameplate',
  'flagshipbridge',
  'shops',
  'shopseast',
  'throat',
  'throatbridge',
  'oculus', 'oculusdown', 'rim', 'void', 'strata', 'threshold', 'skyhole', 'sun', 'skyride', 'crossing', 'floor', 'meridian', 'portal', 'glassfloor', 'glassup', 'mapwall', 'waterwall', 'onyx', 'vortex', 'vortexpool', 'vortexup', 'caustics', 'canopywest', 'vortexlookout', 'banyan', 'banyancrown', 'terrace', 'terraces', 'gardenwall', 'cavernnorth', 'funicular', 'funtop', 'funmid', 'funbottom', 'funrail', 'funcabin', 'deep', 'train', 'trainmeridian', 'trainvesper', 'trainhalcyon', 'cabinmeridian', 'cabinvesper', 'cabinhalcyon', 'bridgesouth', 'bridgef5', 'belly', 'bellytrain', 'droplets', 'escalator', 'speedgates', 'tickethall', 'arrival', 'overlook', 'bench', 'newel', 'disc', 'midride', 'guidearm', 'mast', 'docked', 'validator', 'lifts', 'lift', 'twin', 'liftlobby', 'liftsky', 'liftroom', 'liftup', 'wellgate', 'canopy', 'boardwalk', 'walkbridge', 'koi', 'platformlife', 'waitinglounge', 'halcyon', 'halcyonads', 'halcyonend',
  'shelterslot', 'shelterslotsealed', 'shelterboard', 'shelterboardsealed', 'shelterlever', 'shelterblastopen', 'shelterblast', 'sheltertunnel', 'sheltertunnellanding', 'shelterlocker', 'shelterlockeropen', 'shelterlockermed', 'shelterdoor', 'shelterdrill',
  'shelterairlock', 'shelterstreet', 'sheltercommand', 'sheltercommandwide', 'shelterradio', 'sheltertouch', 'shelterwelcome', 'sheltervillage', 'sheltersquare', 'sheltercrossstreet', 'shelterchalk', 'shelterwindow', 'sheltercanteen', 'shelterkitchen', 'shelterstores', 'shelterdorm', 'shelterfamilies', 'shelterschool', 'shelterquiet', 'sheltergym', 'shelterinfirmary', 'shelterwash', 'shelterlaundry', 'sheltergenerator', 'shelterplant', 'sheltertanks', 'sheltergarden', 'shelterworkshop', 'shelterdeepway', 'shelteramberoff', 'shelteramber', 'sheltertrain',
  'towerdoor', 'towertunnel', 'towerreveal', 'towerbalcony', 'towergallery', 'towerlift', 'towercabin', 'towerroom', 'towerup', 'towergarden', 'towerpool', 'towerplaque', 'towercapacity', 'towerfallout', 'towerfalloutclassic',
  'wingstreet', 'wingvaultdoor', 'wingvaultopen', 'wingvaultaisles', 'wingvaultseeds', 'wingvaulttable', 'wingcinema', 'wingbeam', 'winglobby', 'winglibrary', 'winggallery', 'wingsiding', 'wingsidingdrill', 'wingtrainnose', 'wingsidingdoors', 'wingarmoury', 'winglockers', 'wingcage', 'wingdirectory',
  // the citadel (Restored only): the Great Lock and the garden tunnel, the Life Plant, the Undercroft, the Long Store, the districts, the indoor day
  'lockbalcony', 'locklanding', 'lockouter', 'lockdirty', 'lockscanred', 'lockscangreen', 'lockair', 'lockshower', 'lockdress', 'lockinner', 'lockconcourse', 'lockglass', 'lockstreet', 'locknook', 'lockdrill', 'tunnelhead', 'tunnelexitonly', 'tunnelbend', 'tunnelup',
  'deepvcstart', 'deepvcstartin', 'deepsq1', 'deepsq1in', 'deepbp1', 'deepbp1in', 'deepvcmid', 'deepvcmidin', 'deepsq2', 'deepsq2in', 'deepbp2', 'deepbp2in', 'tunnelbp', 'tunnelbpin',
  'lifedoor', 'lifehall', 'lifeturbine', 'lifealgae', 'lifescrub', 'lifewell', 'lifecontrol', 'lifeboard',
  'croftarch', 'croftview', 'croftpiazza', 'croftfountain', 'croftclock', 'croftmarket', 'croftterrace', 'crofthigh', 'croftnook', 'crofthome',
  'storegate', 'storehall', 'storeaisle', 'storedesk', 'storeboard', 'storecrane', 'storedoors', 'storeback',
  'distmain', 'distsquare', 'distcross', 'distkitchen', 'distcommand', 'distworks', 'disthomes', 'distlane', 'distcare', 'distgarden', 'disteast', 'distnook',
  'daymorning', 'daynoon', 'dayevening', 'daylantern', 'daydrill', 'daylabel',
  'bathsentry', 'bathsslot', 'baths', 'bathspool', 'bathstrain', 'bathssteam', 'bathshot', 'bathsplatform', 'bathsreserve',
  'sealiris', 'sealabove', 'sealhall', 'sealhatches', 'sealtunnel', 'sealfoot', 'sealstair', 'sealdoor',
  'eschall', 'escmouth', 'escvoid', 'escinfill', 'escthreshold', 'escrim', 'escf5', 'escf5ends', 'escf5foot', 'escf6', 'escf6mouth', 'escf6foot',
  'wellglass', 'dischall', 'discglass', 'discglassaway', 'discdrive', 'dischoist', 'discclamp', 'discsleeve', 'discsleeveside', 'discslot', 'discpedestaltop', 'discpedestalbot', 'discinterior', 'discscreen',
  'timebridge', 'timebridgeview', 'esccasing', 'esclink', 'escthroat', 'escf6slot', 'escf6edge',
  'capsule', 'capsuledeep', 'capsulefloor',
  'pendulum', 'pendulumpegs', 'flapboard', 'flapboardclose', 'citymodel', 'cityclose', 'citytrains', 'centrepieces',
  'labroom', 'labgallery', 'labwindow',
  'promenade', 'promenadejoint', 'promenadebridge', 'promenadebay',
  'ghostgrille', 'ghostgrilleup', 'ghostdoor', 'ghostdooropen', 'ghostpassage', 'ghostplatform', 'ghostvault', 'ghostcar', 'ghostcarinside', 'ghostbunks', 'ghostcanteen', 'ghostmap', 'ghosttunnel', 'ghostnorth', 'ghosthistory',
  'grovebridge', 'grovefloor', 'groveroof',
  'atriumentry', 'atriumstair', 'trunkroom',
  'platwest', 'plateast', 'platfw', 'platfe', 'platpavwest', 'platpaveast', 'platcanopy', 'platbelvedere', 'platatriumarch', 'platporter', 'platluggage', 'platportalclear', 'platcustoms', 'platbarriereast',
] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

export interface CameraPreset {
  position: Vec3;
  target: Vec3;
  fov?: number;
  intent: string;
}

const EYE = PLAYER.eyeHeight;
const VX = CAVERN_SHELL.vortex;
const BALCONY_EYE = LOUNGE_ROOM.floorY + PLAYER.eyeHeight;
// Temporary compositions on the Flagship platforms (Task 7 of the Flagship phase 1 finalises the presets).
const islandA = ISLANDS.find((i) => i.id === 'A')!;
const islandFW = ISLANDS.find((i) => i.id === 'FW')!;
const trackF = TRACKS.find((t) => t.id === 'F')!;
const islandC = ISLANDS.find((i) => i.id === 'C')!;
/** Back edge of the cross platform (just clear of the arch wall): the farthest point in front of the Bow. */
const CROSS_PLATFORM_Z = 102.6;
const guestFwdZ = FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'guestFwd')!.offset;
const atriumZ = FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!.offset;

const startPos: Vec3 = [START_POSE.position[0], START_POSE.position[1] + EYE, START_POSE.position[2]];
// Direction for the start pose: three.js YXZ euler (pitch about X, yaw about Y) applied to -Z.
const startDir = new THREE.Vector3(0, 0, -1).applyEuler(
  new THREE.Euler(THREE.MathUtils.degToRad(START_POSE.pitchDeg), START_POSE.yaw, 0, 'YXZ'),
);

const SG = SHELTER.gallery, SQ = SHELTER.quarters, SG_EYE = SG.y + EYE, SQ_EYE = SQ.y + EYE;
const deckEye = -71.8 + EYE;
const view = (position: Vec3, target: Vec3, fov: number, intent: string): CameraPreset => ({ position, target, fov, intent });
/** A standing place in the dorm tower: storey, bay, metres in front of the bay's wall. */
const TW = TOWER.axis, ring = (k: number, b: number, z: number, x = 0, up: number = EYE): Vec3 => { const [px, pz] = bayPoint(b, x, z); return [px, floorY(k) + up, pz]; };
const TOWER_PRESETS = {
  towerdoor: view([39.0, SQ_EYE, 41.35], [34.2, SQ.y + 1.15, 43.9], 68, 'The little square, looking at the portal of the dorm tower\u2019s stairs.'),
  towertunnel: view([TW[0] + 0.1, TOWER.tunnel.pads[1]![4] + EYE - 0.1, TOWER.tunnel.pads[1]![1] - 0.3], [TW[0], TOWER.topY + 0.9, TOWER.tunnel.end - 5], 72, 'Down the last flight of the stair tunnel: low and dim, light at the end of it.'),
  towerreveal: view(ring(10, 0, 1.97, 0.72), [TW[0] - 1.6, TOWER.topY - 4.4, TW[1] - 5], 90, 'The reveal: out of the tunnel onto the top balcony, the whole shaft below, the sun overhead.'),
  towerbalcony: view(ring(10, 25.4, 2.05), [TW[0] + 1, TOWER.topY - 0.4, TW[1] - 1], 84, 'Along the top ring: dome, sun, bridge and the head of the lift.'),
  towergallery: view(ring(6, 9.4, 1.35), ring(6, 13.2, 1.0, 0, 1.25), 72, 'A ring gallery half way down: doors, lamps, somebody\u2019s boots.'),
  towerlift: view(ring(8, 11.2, 2.0), [TW[0], floorY(6) + 1.2, TW[1]], 76, 'The glass lift and the bridges that turn round it, one to a floor.'),
  towercabin: view([TW[0] + 0.25, floorY(7) + 0.5 + EYE, TW[1] - 0.55], [TW[0] - 1.2, floorY(7) + 1.55, TW[1] + 3], 84, 'Riding: the rings going by through two walls of glass.'),
  towerroom: view(ring(10, 2, -0.62, -0.42, 1.66), ring(10, 2, -4.6, 0.25, 0.95), 84, 'A family\u2019s room with its door open: bunks, curtains, the lamp over the rug.'),
  towerup: view([TW[0] - 9.4, TOWER.gardenY + EYE, TW[1] - 3.4], [TW[0] - 1.2, TOWER.gardenY + 15, TW[1] - 0.4], 88, 'From the garden, straight up: ten rings of lit doors and the sun.'),
  towergarden: view([TW[0] + 1.6, TOWER.gardenY + EYE, TW[1] + 12.6], [TW[0] - 1.8, TOWER.gardenY + 3.4, TW[1] - 4], 76, 'The garden: trees, benches, the foot of the lift.'),
  towerpool: view([TW[0] - 6.6, TOWER.gardenY + EYE - 0.1, TW[1] - 11.0], [TW[0] + 3, TOWER.gardenY + 1.6, TW[1] - 2.6], 76, 'By the pool: the rings and the sun lie in it.'),
  towerplaque: view([23.85, SQ_EYE - 0.05, 43.05], [23.76, SQ.y + 1.64, 44.4], 58, 'Welcome hall: the dedication plaque.'),
  towercapacity: view([24.6, SQ_EYE, 41.5], [24.75, SQ.y + 1.95, 44.4], 62, 'Welcome hall: plaque and capacity sign.'),
  towerfallout: view([27.9, SQ_EYE - 0.1, 22.0], [27.86, SQ.y + 1.32, 20.42], 52, 'War room (Restored): the fallout clock.'),
  towerfalloutclassic: view([29.75, SQ_EYE, 28.5], [29.62, SQ.y + 1.7, 26.6], 56, 'Command centre (Classic): the fallout board.'),
} as const satisfies Partial<Record<PresetName, CameraPreset>>;
/** The four wings: street level and the vault's raised floor for the first ones, the foot of the tower for the siding. */
const WE = SQ_EYE, WV = SQ.y + 0.5 + EYE, WG = TOWER.gardenY, WZ = TOWER.axis[1];
const WING_PRESETS = {
  wingstreet: view([69.6, WE, 42.9], [97, SQ.y + 1.7, 42.3], 66, 'East Street from the Deep Way\u2019s foot: library, picture house, garrison, and the vault door closing the view.'),
  wingvaultdoor: view([97.6, WE, 41.2], [104.4, SQ.y + 2.15, 42.7], 76, 'The Vault of the City, shut: a round steel leaf four metres across.'),
  wingvaultopen: view([97.7, WE, 40.3], [104.9, SQ.y + 1.9, 43.2], 80, 'The same door standing open: bolts drawn, gangway down, the aisles beyond.'),
  wingvaultaisles: view([107.6, WV + 0.1, 43.5], [123, SQ.y + 1.75, 40.9], 76, 'In the vault: rows of crated pictures, the long table, the market clock at the end.'),
  wingvaultseeds: view([114.3, WV, 43.6], [114.3, SQ.y + 1.6, 51], 74, 'The seed bank: steel drawers in cold blue light.'),
  wingvaulttable: view([123.9, WV, 43.7], [117.6, SQ.y + 1.3, 41.6], 74, 'The reading table under its green lamps, records behind.'),
  wingcinema: view([90.75, SQ.y - 0.25 + EYE, 32.2], [90.7, SQ.y + 1.1, 18], 80, 'The picture house from the middle aisle, a film running.'),
  wingbeam: view([86.6, SQ.y - 1.4 + EYE, 21.0], [90.4, SQ.y + 2.35, 31], 80, 'From beside the stage, looking back: the beam from the booth with the dust in it.'),
  winglobby: view([95.2, WE, 38.9], [87.2, SQ.y + 1.15, 37.6], 78, 'The picture house\u2019s lobby.'),
  winglibrary: view([77.6, WE, 39.0], [76.4, SQ.y + 2.7, 26], 86, 'The library from its door: two storeys, the stairs either side, the fire.'),
  winggallery: view([82.95, SQ.y + WINGS.library.y + EYE, 38.6], [73.0, SQ.y + 2.7, 27.5], 82, 'On the library\u2019s gallery: shelves, a ladder on its rail, the tables below.'),
  wingsiding: view([5.4, WG + EYE, WZ - 10.2], [-3.4, WG + 1.25, WZ + 3.0], 76, 'The evacuation siding, asleep.'),
  wingsidingdrill: view([5.4, WG + EYE, WZ - 10.2], [-3.4, WG + 1.25, WZ + 3.0], 76, 'The same in a drill: lamps on in the cars.'),
  wingtrainnose: view([2.2, WG + EYE, WZ - 17.3], [-2.9, WG + 0.95, WZ - 11.5], 74, 'The nose of CD-7 at the tunnel\u2019s mouth, headlights burning.'),
  wingsidingdoors: view([18.6, WG + EYE, WZ + 1.7], [13.2, WG + 1.35, WZ - 0.1], 62, 'The blast doors under the arcade of the tower\u2019s garden.'),
  wingarmoury: view([74.2, WE, 46.3], [74.6, SQ.y + 1.5, 56], 80, 'The armoury from its door: sign-out desk, flag, insignia.'),
  winglockers: view([78.0, WE, 51.9], [88, SQ.y + 1.2, 50.3], 74, 'Between the lockers: names over every one.'),
  wingcage: view([87.75, WE, 47.6], [92.4, SQ.y + 1.05, 52.6], 78, 'The mesh cage at the end of the aisles, its gate locked.'),
  wingdirectory: view([24.2, SQ_EYE, 42.35], [21.6, SQ.y + 2.02, 42.35], 56, 'Welcome hall: the directory, with the tower and the new wings on it.'),
} satisfies Partial<Record<PresetName, CameraPreset>>;
/** Everything off East Street stands further east in the Restored station (wings/plan.ts); the siding, and the directory on Main Street, do not. */
const eastward = <T extends Record<string, CameraPreset>>(all: T): T => Object.fromEntries(Object.entries(all).map(([n, p]) => (p.position[0] > 66 && WING_SHIFT ? [n, { ...p, position: [p.position[0] + WING_SHIFT, p.position[1], p.position[2]], target: [p.target[0] + WING_SHIFT, p.target[1], p.target[2]] }] : [n, p]))) as unknown as T;
/** The shelter (spec 7.10). Trains, doors and light are run to the state named in world/metro.ts STAGED_SHELTER. */
const SHELTER_PRESETS = {
  sealiris: view([9, -40.4, 53], [0, -32, 76], 52, 'The sky iris shut over flight F4 and the masts, amber on its seams.'),
  sealabove: view([6, THRESHOLD.y + EYE, 64.5], [0, -32, 76], 75, 'The shut iris from the Threshold: twelve petals, the cuffs round both bands of F4.'),
  sealhall: view([0, 3.4, 60], [0, -1, 74], 70, 'The cap under the hall floor, round the glass of the Sinking Floor.'),
  sealhatches: view([-8, -43, 84], [-17, -32, 77], 60, 'Hatches clamped on both lift tubes.'),
  sealtunnel: view([10.0, -8.4, 158.7], [10.2, -8.95, 160.2], 86, 'The blast door of the old service way with its hand-worked wicket.'),
  sealfoot: view([-28.6, -69.55, 90.6], [-27.4, -70, 95], 66, 'Behind the stone of the north wall: the foot of the escape stair.'),
  sealstair: view([-24.2, -54.2, 100.2], [-27.5, -62, 101], 84, 'Down the escape stair.'),
  sealdoor: view([-10.4, THRESHOLD.y + EYE, 84.6], [-14.3, -28.9, 88.3], 60, 'The door of the escape stair in the wall of the Threshold.'),
  shelterslot: view([-1.4, SG_EYE, SG.zMin + 1.15], [0.6, -50, 74], 66, 'Command gallery, at the slot: the whole nave in daylight, bridge below, map wall at the far end.'),
  shelterslotsealed: view([-1.4, SG_EYE, SG.zMin + 1.15], [0.6, -50, 74], 66, 'The same view sealed: amber, last trains parked, the far mouths shut.'),
  shelterboard: view([1.2, SG_EYE - 0.1, 131.3], [SG.boardX, SG.y + 1.28, 130.3], 60, 'Command gallery looking east: slot on the left, lever, status board filling the end wall.'),
  shelterboardsealed: view([5.7, SG_EYE - 0.12, 131.0], [SG.boardX, SG.y + 1.36, 130.72], 60, 'Status board with every flap turned.'),
  shelterlever: view([SG.lever.x - 1.05, SG.y + 1.55, SG.lever.z + 1.25], [SG.lever.x + 0.1, SG.y + 0.66, SG.lever.z], 50, 'The drill lever on its pedestal, the slot behind.'),
  shelterblastopen: view([-5.4, -44.5, 32.5], [-10.75, -45.35, 20], 50, 'Meridian south mouth in normal service.'),
  shelterblast: view([-5.4, -44.5, 32.5], [-10.75, -45.35, 20], 50, 'The same mouth sealed: two stone-faced leaves locked on the centre line, foot cut round the rails.'),
  sheltertunnel: view([SHELTER.way.nodes[0]![0] - 1.6, SHELTER.mouth[1] + 1.35, SHELTER.way.nodes[0]![1]], [-4.3, -15.2, SHELTER.way.nodes[0]![1]], 64, 'Old service way, first flight down.'),
  sheltertunnellanding: view([-3.1, SHELTER.mouth[1] - SHELTER.way.drop + EYE, SHELTER.way.nodes[1]![1] + 1.0], [-5.6, SHELTER.mouth[1] - SHELTER.way.drop + 1.0, SHELTER.way.nodes[1]![1] - 1.4], 74, 'Second landing: domed brick chamber, painted sign, the next flight dropping away.'),
  shelterlocker: view([27.6, deckEye - 0.05, 57.2], [28.2, SQ.y + 1.25, 54], 64, 'South transept wall from the boardwalk: ordinary stone but for a hairline and two small engraved emblems.'),
  shelterlockeropen: view([27.6, deckEye - 0.05, 57.2], [28.2, SQ.y + 1.25, 54], 64, 'The same wall in a drill: locker rolled out, door to the quarters open, tongue across to the deck.'),
  shelterlockermed: view([40.0, deckEye + 0.1, 57.6], [40.1, SQ.y + 1.2, 54], 58, 'Second bay: rolled cots, medical cases, blankets, water.'),
  shelterdoor: view([SQ.doorX - 0.2, deckEye, 56.7], [SQ.doorX - 0.1, SQ.y + 1.2, 50], 62, 'Through the open wall into the airlock.'),
  shelterdrill: view([29.6, SQ_EYE, 42.1], [21.6, SQ.y + 1.1, 41.7], 70, 'Main street in a drill: the folding cots come down for a crowded night.'),
  shelterairlock: view([27.9, SQ_EYE, 51.7], [25.6, SQ.y + 1.25, 45.5], 74, 'Decontamination airlock: stalls and drain on one side, suits and the warden\u2019s post on the other, main street beyond.'),
  shelterstreet: view([31.2, SQ_EYE, 42.6], [47, SQ.y + 1.35, 42.2], 68, 'Main street, looking east.'),
  sheltercommand: view([33.6, SQ_EYE + 0.15, 36.6], [26.4, SQ.y + 1.0, 32.0], 74, 'Command centre: the plotting table under its lamps, the wall of gauges, the periscope.'),
  sheltercommandwide: view([26.0, SQ_EYE + 0.1, 28.6], [34.6, SQ.y + 1.35, 34.2], 76, 'Command centre from the gauges: logbooks, exchange, periscope.'),
  shelterradio: view([28.6, SQ_EYE - 0.1, 24.4], [24.4, SQ.y + 1.05, 20.6], 68, 'Radio room.'),
  sheltertouch: view([25.3, SQ_EYE, 22.6], [25.25, SQ.y + 1.15, 20.6], 74, 'War room (Restored): standing at the touch table, the city lying under the wall of screens.'),
  shelterwelcome: view([29.4, SQ_EYE, 43.6], [23.0, SQ.y + 1.6, 41.3], 76, 'Restored: the welcome hall, just inside the airlock.'),
  sheltervillage: view([28.1, SQ_EYE, 42.7], [44, SQ.y + 1.55, 42.3], 66, 'Restored: the village street from the airlock door.'),
  sheltersquare: view([36.6, SQ_EYE, 43.3], [43.4, SQ.y + 1.85, 41.9], 78, 'Restored: the little square, fountain and tree under its sun.'),
  sheltercrossstreet: view([39.9, SQ_EYE, 33.2], [39.6, SQ.y + 1.45, 20], 70, 'Restored: down the cross street, barber on the right.'),
  shelterchalk: view([54.2, SQ_EYE - 0.35, 43.3], [50.4, SQ.y + 0.95, 40.9], 66, 'Restored: chalk on the panelling, hopscotch, bunting overhead.'),
  shelterwindow: view([44.6, SQ_EYE - 0.1, 36.6], [41.8, SQ.y + 1.62, 36.1], 60, 'Restored: a light-box window in dormitory 1; its sky keeps the station\u2019s hours.'),
  sheltercanteen: view([32.3, SQ_EYE, 48.6], [43.6, SQ.y + 1.1, 48.2], 72, 'Canteen, laid for supper, hatch to the kitchen at the far end.'),
  shelterkitchen: view([48.6, SQ_EYE, 45.9], [51.8, SQ.y + 1.05, 51.2], 74, 'Kitchen: the range.'),
  shelterstores: view([60.3, SQ_EYE, 46.9], [56.4, SQ.y + 1.05, 50.0], 74, 'Stores.'),
  shelterdorm: view([54.0, SQ_EYE, 37.6], [44.4, SQ.y + 1.15, 35.2], 72, 'Dormitory 1.'),
  shelterfamilies: view([47.9, SQ_EYE, 24.6], [43.0, SQ.y + 1.0, 27.8], 76, 'Dormitory 2, a family bay.'),
  shelterschool: view([62.4, SQ_EYE - 0.1, 38.2], [57.2, SQ.y + 0.95, 34.2], 74, 'School and family room.'),
  shelterquiet: view([59.6, SQ_EYE - 0.1, 28.2], [59.6, SQ.y + 1.5, 21.4], 66, 'Quiet room.'),
  sheltergym: view([36.9, SQ_EYE, 24.7], [32.4, SQ.y + 1.0, 21.4], 78, 'Gym.'),
  shelterinfirmary: view([50.5, SQ_EYE, 16.2], [43.6, SQ.y + 1.0, 11.8], 72, 'Infirmary.'),
  shelterwash: view([55.4, SQ_EYE, 17.2], [54.0, SQ.y + 1.2, 11.0], 74, 'Showers and washroom.'),
  shelterlaundry: view([62.4, SQ_EYE, 16.0], [59.4, SQ.y + 1.15, 11.6], 78, 'Laundry.'),
  sheltergenerator: view([36.9, SQ_EYE + 0.1, 17.4], [27.6, SQ.y + 1.5, 13.2], 74, 'Generator hall.'),
  shelterplant: view([22.35, SQ_EYE, 8.9], [24.5, SQ.y + 1.2, 2.2], 72, 'Air plant: three filter drums, manifold, fan running.'),
  sheltertanks: view([36.9, SQ_EYE, 7.6], [31.2, SQ.y + 2.1, 2.6], 78, 'Water tanks, fed by the hot spring.'),
  sheltergarden: view([42.9, SQ_EYE, 5.3], [56, SQ.y + 1.15, 4.7], 70, 'The garden under its lamps.'),
  shelterworkshop: view([43.6, SQ_EYE, -1.9], [38.4, SQ.y + 1.0, -7.2], 72, 'Workshop.'),
  shelterdeepway: view([66.0, -65.2 + EYE, 90], [66.5, -65.2 + 1.3, 60], 62, 'The Deep Way, half way.'),
  shelteramberoff: view([13.5, VESPER.topY + EYE, 70.2], [-24, -56, 80], 68, 'Crossing floor in normal light (pair of shelteramber).'),
  shelteramber: view([13.5, VESPER.topY + EYE, 70.2], [-24, -56, 80], 68, 'Crossing floor in a drill: everything warm amber.'),
  sheltertrain: view([13.4, VESPER.topY + EYE, 80.9], [9.3, VESPER.topY + 1.2, VESPER.trackZ[1]], 62, 'A last train parked with its doors open.'),
} satisfies Partial<Record<PresetName, CameraPreset>>;
const [L1E, THE, MDE, CRE, HCE] = [LANDINGS.L1.y, THRESHOLD.y, MERIDIAN.topY, VESPER.topY, HALCYON.topY].map((y) => y + EYE) as [number, number, number, number, number];
/** Escalator openings, ends and the deck between two units (npm run escalator-shots). */
const ESCALATOR_PRESETS = {
  eschall: view([6.1, EYE + 0.15, 60.0], [10.3, 0.1, 66.2], 60, 'Hall throat: stone kerb, bronze balusters over clear glass, closed right round to the oculus ring.'),
  escmouth: view([10.2, EYE + 0.05, 60.6], [10.2, -0.9, 65], 60, 'Hall mouth of F1: red on the arriving unit, green on the departing one, bronze hoop and deck between them.'),
  escvoid: view([15.1, L1E - 0.1, 82.6], [12.0, L1E - 1.45, 79.3], 62, 'Landing L1: kerb, glass and bronze rail beside the F1 newels, the lower landings far below.'),
  esccasing: view([14.2, L1E - 0.3, 80.5], [11.9, -8.0, 76.5], 55, 'F1 casing: fitted satin panels with a rolled lower edge, a warm line under the deck.'),
  esclink: view([7.0, L1E - 0.1, 82.6], [8.1, -9.4, 79.6], 62, 'Where F1 and F2 meet L1: one row of newels, the slot between the flights closed by the same foot and hoop.'),
  escinfill: view([10.2, L1E + 0.05, 82.2], [10.2, L1E - 0.75, 78.6], 58, 'Foot of F1: the satin deck with its studs climbing between the two balustrades.'),
  timebridge: view([-13.6, L1E + 0.05, 83.0], [2.5, L1E - 1.2, 81.4], 62, 'Landing L1, the time bridge: 1910 mosaic, bronze lanterns, the escalators from the hall arriving on the right.'),
  timebridgeview: view([7.65, L1E + 0.02, 82.0], [7.65, L1E + 0.05, 92], 60, 'The lookout: turned bronze rail, the depth plaque, and the Ghost Station glowing amber behind its grille.'),
  escthreshold: view([2.6, THE, 82.9], [8, THE - 1.2, 79], 70, 'Threshold: the F4 mouth in the sky-hole rim, F3 arriving behind.'),
  escrim: view([-3, THE - 0.1, 60.5], [1, THE - 1.3, 65], 65, 'Threshold: the guard round the sky hole.'),
  escf5: view([2.0, MDE + 0.05, 116.4], [6.6, MDE - 1.35, 110.4], 62, 'Meridian: F5 opening, oak rail carried on beside the new newels.'),
  escf5ends: view([4.7, MDE - 0.45, 115.2], [5.75, MDE - 1.5, 113.5], 55, 'F5 ends up close: green where you board, red where riders arrive.'),
  escf5foot: view([8.9, CRE - 0.1, 69.0], [5.6, CRE - 1.1, 73], 62, 'Crossing: foot of F5.'),
  escthroat: view([9.2, -3.95, 72.4], [9.6, -0.6, 66], 75, 'Riding F1 up through the dome: the lined stone slot, the hall vault beyond.'),
  escf6slot: view([-30.5, HCE, 60.5], [-35.5, -75, 67.8], 65, 'Halcyon: F6 leaves through a framed ceiling slot and a wall cut to the slope of its casing.'),
  escf6edge: view([-25.5, HCE, 72.6], [-31.2, HCE + 0.7, 68.4], 65, 'Halcyon: F6 passing clear over the screen doors and the train.'),
  escf6: view([-47.2, CRE + 0.1, 64.9], [-42.2, CRE - 1.5, 68.6], 66, 'Crossing: F6 opening, dark stone kerb, clear glass, satin rail, limestone reveal.'),
  escf6mouth: view([-47.0, CRE - 0.05, 67.8], [-42.8, CRE - 1.9, 67.8], 60, 'F6 mouth straight on.'),
  escf6foot: view([-20.5, HCE - 0.15, 67.6], [-24.9, HCE - 1.1, 68.0], 66, 'Halcyon: foot of F6.'),
} satisfies Partial<Record<PresetName, CameraPreset>>;
/** Camera in hall-local (s, y, t) of the Halcyon hall. */
const bathsView = (p: Vec3, q: Vec3, fov: number, intent: string): CameraPreset => {
  const [px, pz] = halcyonPoint(p[0], p[2]), [tx, tz] = halcyonPoint(q[0], q[2]);
  return { position: [px, p[1], pz], target: [tx, q[1], tz], fov, intent };
};

export const PRESETS: Record<PresetName, CameraPreset> = {
  ...SHELTER_PRESETS, ...TOWER_PRESETS, ...eastward(WING_PRESETS), ...DEEP_VIEWS, ...LOCK_VIEWS, ...LIFE_VIEWS, ...CAVE_VIEWS, ...STORE_VIEWS, ...DISTRICT_VIEWS, ...DAY_VIEWS,
  ...ESCALATOR_PRESETS,
  balcony: {
    position: startPos,
    target: [startPos[0] + startDir.x * 60, startPos[1] + startDir.y * 60, startPos[2] + startDir.z * 60],
    intent: 'Start pose: standing at the top of the grand stair, looking down the length of the hall.',
  },
  concourse: {
    // Floor level at the foot of the stair, a little off-axis, looking north up the hall: kiosk clock mid-frame,
    // departures board and arches terminating the vista.
    position: [-9, EYE, STAIR.zMax + 4],
    target: [-2, 12, CONCOURSE.zMax - 20],
    intent: 'Eye-level at the stair foot looking north: kiosk, board, arches, vault.',
  },
  kiosk: {
    // 3/4 view from the sun side (south-west of the kiosk) so the brass clock faces catch light.
    position: [KIOSK.center[0] - 9, EYE + 0.6, KIOSK.center[1] - 11],
    target: [KIOSK.center[0], KIOSK.clockY - 1.5, KIOSK.center[1]],
    intent: 'Three-quarter view of the four-faced clock, looking slightly up at it.',
  },
  window: {
    // Look toward the sun (-X) into the middle window bay: beams cross the camera and floor.
    position: [12, EYE, KIOSK.center[1] - 20],
    target: [CONCOURSE.xMin, 9, KIOSK.center[1]],
    fov: 58,
    intent: 'Contre-jour toward the west window bay at z = 50 to read the light beams.',
  },
  arches: {
    position: [0, EYE, ARCHES.zMin - 36],
    target: [0, 6, 220],
    intent: 'Centred on the middle arch, looking through to the shed and tracks beyond.',
  },
  platform: {
    // On FW beside the Flagship track F (nose at RAIL.trainStopNoseZ), looking back toward the concourse arches.
    position: [islandFW.xMax - 1.2, EYE, 168],
    target: [trackF.centerX - 1, 3.4, RAIL.trainStopNoseZ - 12],
    intent: 'Standing on the Flagship platform FW alongside track F, looking back toward the concourse.',
  },
  shed: {
    position: [0, 16, SHED.zMin + 10],
    target: [0, 19, 300],
    fov: 68,
    intent: 'High view under the roof, down the axis of the trusses.',
  },
  haze: {
    position: [islandFW.centerX, EYE, 330],
    target: [islandFW.centerX, 3.2, 700],
    intent: 'On FW near the shed end, looking north where the tracks dissolve into golden fog.',
  },
  lounge: {
    // Inside the room, just past the doors, looking toward the south-west windows: sun beams, drapes, the seating group.
    position: [4.6, LOUNGE_ROOM.floorY + EYE, LOUNGE_ROOM.zMax - 2.5],
    target: [-8, LOUNGE_ROOM.floorY + 0.5, LOUNGE_ROOM.zMin + 3.5],
    fov: 60,
    intent: 'First-class lounge, just inside the doors, looking toward the south-west windows and the low sun.',
  },
  loungedoor: {
    // From the balcony, looking at the closed etched-glass doors in the hall's south wall.
    position: [1.6, BALCONY_EYE, 6.2],
    target: [0, LOUNGE_ROOM.floorY + 2.4, LOUNGE_ROOM.door.zMax],
    fov: 58,
    intent: 'From the balcony toward the closed walnut-and-etched-glass doors of the first-class lounge.',
  },
  booking: {
    position: [BOOKING_OFFICE.windowCentersX[1] + 4, EYE, BOOKING_OFFICE.faceZ + 7],
    target: [BOOKING_OFFICE.windowCentersX[1] - 1, 1.6, BOOKING_OFFICE.faceZ],
    intent: 'Three-quarter view of the booking office ticket windows under the balcony.',
  },
  concierge: {
    position: [CONCIERGE.interact.centerX - 4, EYE, CONCIERGE.desk.zMax + 6],
    target: [CONCIERGE.interact.centerX + 1, 1.4, CONCIERGE.faceZ],
    intent: 'Three-quarter view of the concierge desk, bell and key-box wall.',
  },
  gates: {
    position: [-6, EYE + 0.4, GATES.zMin - 9],
    target: [0, 1.2, GATES.lineZ + 4],
    intent: 'Approaching the centre bank of ticket gates, arches and board beyond.',
  },
  bridge: {
    position: [islandA.xMax - 0.9, EYE, FOOTBRIDGE.stairBottomZ - 9],
    target: [1.5, FOOTBRIDGE.soffitY - 2.2, FOOTBRIDGE.centerZ],
    fov: 60,
    intent: 'From island A looking north-east: the FW stair climbing in flights with landings, the footbridge spanning the shed over the Grove, clear air between its soffit and the Flagship roof.',
  },
  bridgedeck: {
    position: [4.2, FOOTBRIDGE.deckTopY + EYE, FOOTBRIDGE.centerZ + 0.9],
    target: [-1.0, 4.0, FOOTBRIDGE.centerZ - 30],
    intent: 'On the bridge deck looking south over the parapet onto the Flagship roof and the Grove, the FE stair head beside.',
  },
  boarding: {
    position: [islandFW.centerX - 2.3, EYE, atriumZ - 4.6],
    target: [islandFW.xMax - 0.2, 0.75, atriumZ + 0.4],
    fov: 55,
    intent: 'On FW walking up from the concourse toward the Atrium portal: oxblood runner, brass stanchions and rope, walnut concierge lectern with its lamp.',
  },
  flagshipend: {
    position: [islandFW.xMax - 0.9, EYE, islandFW.zMax - 22],
    target: [islandFW.centerX - 0.5, 0.7, islandFW.zMax + 4],
    intent: 'Toward the far end of FW (z 545): end railing with its centre pier and lamps, the wide-gauge F track running on into the haze.',
  },
  flagshipbow: {
    // Cross platform on the track axis, stepped back and raised a little so the buffer railing clears the whole face.
    position: [0, 2.6, 98],
    target: [0, 4.6, FLAGSHIP.noseZ + 14],
    fov: 66,
    intent: 'From the cross platform at the buffer end, face to face with the Bow: the sheer, curved, raked three-storey glass prow in its slim bronze frame, the amphitheatre glowing inside.',
  },
  flagshipbow34: {
    // On the cross platform off the FE corner, ~16 m from the nose (the farthest spot in front of it): the Bow three-quarter, face and flank together.
    position: [7.2, EYE + 0.6, CROSS_PLATFORM_Z],
    target: [0.5, 4.4, FLAGSHIP.noseZ + 9],
    fov: 58,
    intent: 'Three-quarter view of the Bow from the FE end of the cross platform: the glass face wrapping its radiused corners into the tumblehome, terraces visible through it.',
  },
  flagshipside: {
    // FE, a little aft of the nose, looking north-west along the flank: tumblehome, ribbon glazing, pinstripes, skyline.
    position: [6.5, EYE, 125],
    target: [-1.2, 3.6, 175],
    fov: 62,
    intent: 'Standing on FE beside the Bow, three-quarter view north-west along the body: one seamless bronze skin stepping down from the Bow tower.',
  },
  flagshipportal: {
    // FE, a little south of the Atrium portal, looking across at it: two storeys of bronze-framed glass in the flank.
    position: [8.6, EYE, atriumZ - 8.5],
    target: [2.6, 3.4, atriumZ + 1.0],
    fov: 60,
    intent: 'On FE beside the boarding point: the Atrium portal, two-storey bronze-framed glass leaves flush in the curved flank, the atrium glowing behind.',
  },
  flagshipdoor: {
    // FE just south of the forward guest door, close and oblique: the flush bronze leaves and their reveal.
    position: [6.2, EYE, guestFwdZ - 5.5],
    target: [2.9, 2.0, guestFwdZ + 0.4],
    fov: 50,
    intent: 'Close on the forward guest door from FE: bronze leaves flush with the skin, the fine reveal, the doorway when open.',
  },
  flagshipnameplate: {
    // FE looking through the clear corridor between the freestanding Atrium portal pier (|x| >= 3.58) and hull (|x| = 3.00).
    position: [3.34, 1.48, atriumZ - 3.65],
    target: [3.0, 1.42, atriumZ - 1.975],
    fov: 38,
    intent: 'Close on the Flagship nameplate beside the Atrium portal: unobstructed through the open gap between portal pier and hull.',
  },
  flagshipbridge: {
    // On the footbridge deck over the Grove, looking down the roofline north: glass roofs, Promenade strip, towers, the Dome.
    position: [2.2, FOOTBRIDGE.deckTopY + EYE, FOOTBRIDGE.centerZ + 1.2],
    target: [0, 6.2, FOOTBRIDGE.centerZ + 60],
    fov: 60,
    intent: 'From the footbridge deck looking north along the Flagship roof: the Grove and Atrium glass roofs, the skyline stepping, the Dome beyond.',
  },
  platformend: {
    position: [islandC.centerX + 2.5, EYE, PLATFORM_END.endZ - 14],
    target: [islandC.centerX - 1, 0.6, PLATFORM_END.endZ + 6],
    intent: 'Island C near its far end: staff ramp, locked gate, warning signs, starter signals, mirrors.',
  },
  shops: {
    // Inside the aisle (between colonnade face x -24 and shopfront face x -27.2) so no column blocks the view.
    position: [-25.4, EYE, SHOPS.units[0].bayZ - 11],
    target: [-28.6, 1.7, SHOPS.units[0].bayZ],
    intent: 'West aisle: the newsagent & tobacconist shopfront, florist beyond.',
  },
  shopseast: {
    position: [25.4, EYE, SHOPS.units[2].bayZ - 11],
    target: [28.6, 1.7, SHOPS.units[2].bayZ],
    intent: 'East aisle: coffee & pastries counter, travellers\u2019 conveniences beyond.',
  },
  throat: {
    position: [islandFW.xMax - 0.8, EYE + 0.3, islandFW.zMax - 1.2],
    target: [islandFW.centerX - 8, -1.5, islandFW.zMax + 80],
    fov: 55,
    intent: 'From the far end of FW looking out over the west half of the throat: pointwork, gantries, lines fanning out.',
  },
  throatbridge: {
    position: [-6, FOOTBRIDGE.deckTopY + EYE, FOOTBRIDGE.zMax - 0.7],
    target: [4, -1, PLATFORM_END.endZ + 160],
    fov: 50,
    intent: 'From the footbridge deck looking north down the platforms to the throat and the lines beyond.',
  },
  oculus: { position: [7, EYE, OCULUS.cz - 20], target: [0, -4, OCULUS.cz], intent: 'From the hall floor south of the oculus: curb, balustrade, chandelier above, light rising.' },
  oculusdown: { position: [-10.7, EYE + 0.2, OCULUS.cz + 1.5], target: [3, -15, OCULUS.cz], fov: 70, intent: 'Leaning over the rail: the void, crisscross flights, the disc, the eclipse far below.' },
  rim: { position: [-8.0, EYE, 66.4], target: [3, -2.5, 77], fov: 72, intent: 'Standing at the south-west balustrade: the ring, the gangway gates and the void seen through the openwork.' },
  void: { position: [-14, LANDINGS.L1.y + EYE, 81.8], target: [6, -24, 66], fov: 68, intent: 'On L1: era bands, light rings, flights crossing the void.' },
  strata: { position: [5.0, -15 + EYE, 71.2], target: [-19, -17.5, 70], fov: 70, intent: 'On F2 mid-flight looking across the void at the raw strata band: beds, overhangs, machined ring cuts.' },
  threshold: { position: [-9.5, THRESHOLD.y + EYE, 82.6], target: [5, -42, 58], fov: 66, intent: 'Threshold: speed gates, F4 dropping through the sky hole.' },
  skyhole: { position: [42, VESPER.topY + EYE, 68], target: [0, SKY.y - 1, OCULUS.cz], fov: 68, intent: 'From the Crossing floor east of the bridge looking up at the unobstructed eclipse, F4 flights and disc descending out of the buried sky.' },
  sun: { position: [-24, VESPER.topY + EYE, 74], target: [-18, SKY.y, 60], fov: 64, intent: 'From the Crossing floor looking up into the buried noon sky with the sharp SSE solar disc in frame.' },
  skyride: { position: [5.0, SKY.y - 1.1, 71.5], target: [-1, MERIDIAN.topY + 4, 34], fov: 70, intent: 'Riding F4 just as you emerge down through the sky hole: noon blue sky overhead, curved rim behind, Meridian bridge and map wall ahead.' },
  crossing: { position: [-40, VESPER.topY + EYE, 70], target: [20, -52, 78], fov: 66, intent: 'Along the transept: Meridian bridge crossing overhead, sky, funicular beyond.' },
  floor: { position: [21.5, VESPER.topY + EYE, 70.5], target: [-18, -57, 74.5], fov: 66, intent: 'Standing east of the disc landing looking west along the transept: bench-planters, the coffee pod, 2035 well gate, limestone & satin enamel inlays, glass panel, Vesper PSDs and the floating Meridian bridge overhead.' },
  meridian: { position: [3, MERIDIAN.topY + EYE, 40], target: [0, MERIDIAN.topY - 2, 110], intent: 'On the floating Meridian island looking north along the bridge.' },
  portal: { position: [6.8, MERIDIAN.topY + EYE, 114.6], target: [MERIDIAN.trackX[1], MERIDIAN.railY + 2.3, 146], fov: 58, intent: 'From the Meridian north platform clear of F5 looking alongside the screen doors straight into the southbound arrival portal bore: stainless reveal, horseshoe lining, ring ribs receding into darkness.' },
  glassfloor: { position: [-24, VESPER.topY + EYE, 66], target: [-16, HALCYON.topY, 80], intent: 'Standing on the glass panel looking down at the Halcyon platform.' },
  glassup: { position: [HALCYON.centre[0], HALCYON.topY + EYE, HALCYON.centre[1]], target: [-10, -40, 80], fov: 72, intent: 'From the Halcyon platform looking up through the glass: bridge, droplets, sky.' },
  mapwall: { position: [0, MERIDIAN.topY + EYE, 70], target: [0, (MAP_WALL.yMin + MAP_WALL.yMax) / 2, MAP_WALL.z], intent: 'From the Meridian island facing the map wall and running clock under the sky.' },
  waterwall: { position: [-34, VESPER.topY + EYE, 70.6], target: [VX.x, -56, VX.z], fov: 66, intent: 'Crossing floor west end on axis: the rain vortex in its cliff of wet rock and jungle, thin falls on both sides.' },
  onyx: { position: [34, VESPER.topY + EYE, 68.0], target: [60, -54, 76.5], fov: 66, intent: 'Crossing floor east end (clear of the funicular) facing the banyan that has broken through the east side of the shell.' },
  vortex: { position: [-42, VESPER.topY + EYE, 76], target: [VX.x, -56, VX.z - 0.4], fov: 66, intent: 'The whole fall of the rain vortex, from the overgrown lip at the sky edge to the roaring pool.' },
  vortexpool: { position: [-52, VESPER.topY + EYE, 78.5], target: [VX.x, -67, VX.z - 0.2], fov: 66, intent: 'At the west rail: the roaring pool among its boulders, mist rolling out of the foot of the water.' },
  vortexup: { position: [-57.3, VESPER.topY + EYE, 76.2], target: [VX.x, -40, VX.z], fov: 74, intent: 'At the west rail looking up the falling water into the overgrown lip and the sky.' },
  caustics: { position: [-53, VESPER.topY + EYE, 75.5], target: [-65, -62, 81.5], fov: 46, intent: 'Wet rock, moss and ferns beside the pool, water-light rippling over them.' },
  canopywest: { position: [-24.5, -45.9 + EYE, 61.95], target: [-60, -47.5, 70], fov: 66, intent: 'On the west arm of the canopy walk: oak and glass winding through the treetops towards the rain vortex.' },
  vortexlookout: { position: [-51.6, -48.2 + EYE, 73.4], target: [VX.x, -51, VX.z], fov: 72, intent: 'The round lookout in the spray: the whole weight of the fall ten metres away, the pool far below the rail.' },
  banyan: { position: [38, VESPER.topY + EYE, 81], target: [60, -51.5, 69.5], fov: 72, intent: 'The banyan that has come through the east side of the shell: trunks, roots round both tunnels, slabs of broken sandstone.' },
  banyancrown: { position: [46, VESPER.topY + EYE, 80.5], target: [60, -50, 66], fov: 72, intent: 'Close under the banyan: roots as thick as a train, ferns in every crook, air roots coming down.' },
  terrace: { position: [7.5, MERIDIAN.topY + EYE, 103], target: [20, -46.5, 112], fov: 64, intent: 'From the Meridian island across the track: the planted terraces of the north nave arm, close.' },
  terraces: { position: [-7.4, MERIDIAN.topY + EYE, 117], target: [19, -43.6, 98], fov: 66, intent: 'From the north end of the Meridian island: the long green wall stepping up to the sky rim.' },
  gardenwall: { position: [-9.6, -70.6, 107], target: [-21, -57, 117], fov: 74, intent: 'On the west boardwalk belvedere looking up the terraces, water stepping down between them.' },
  cavernnorth: { position: [0, MERIDIAN.topY + EYE, 84], target: [2, -42.5, 128], fov: 62, intent: 'Along the Meridian island to the north end: jungle on both sides, vines let down from the rim of the sky.' },
  funicular: { position: [51.0, VESPER.topY + EYE + 0.3, 81.2], target: [31.5, -45.5, FUNICULAR.z], fov: 66, intent: 'From the east Crossing floor beside the bottom station looking up the white girder track as the level barrel cabin comes down out of the buried sky toward the camera.' },
  funtop: { position: [12.6, THRESHOLD.y + EYE, 70.6], target: [22.6, THRESHOLD.y + 1.75, 74.2], fov: 60, intent: 'Threshold: the funicular portal arch in the rib wall and the lit vault behind it, the barrel cabin docked behind its glass screens with the doors open.' },
  funmid: {
    // Square to the track beside the passing cabin (staged at 0.6 of the ride, src/metro/funicular.ts).
    ...(() => { const p = funicularPose(0.6 * FUNICULAR_TRAVEL); return { position: [p.x - 2.6, p.y + 0.4, FUNICULAR.z - 8.6] as Vec3, target: [p.x + 0.2, p.y - 0.7, FUNICULAR.z] as Vec3 }; })(),
    fov: 52, intent: 'Mid-incline: the barrel level in its tilted cradle, wheels on the rails, girders, rope and rollers under it, the cavern behind.',
  },
  funbottom: { position: [48.6, VESPER.topY + EYE, 67.2], target: [55.2, VESPER.topY + 2.1, 74.2], fov: 62, intent: 'Crossing floor: the bottom station, white portal ribs stepping down with the track, the barrel docked behind glass screens with the doors open.' },
  funrail: {
    // Just over one rail, looking up between the girders at the oncoming carriage (staged at 0.54).
    ...(() => { const s = 0.7 * FUNICULAR_RAIL_LEN, r = funicularRail(s), q = funicularRail(s - 6); return { position: [r.x + 1.05, r.y + 0.75, FUNICULAR.z + 1.55] as Vec3, target: [q.x + 0.3, q.y + 0.35, FUNICULAR.z - 0.25] as Vec3 }; })(),
    fov: 60, intent: 'Rail close-up: plate girders, chairs and railheads, the haul rope on its rollers, the carriage and its cradle coming down.',
  },
  funcabin: {
    ...(() => { const p = funicularPose(0.4 * FUNICULAR_TRAVEL), y = p.y - FUNICULAR.floorBelow; return { position: [p.x + 1.4, y + 1.6, FUNICULAR.z + 0.62] as Vec3, target: [p.x - 2.4, y + 1.35, FUNICULAR.z - 0.25] as Vec3 }; })(),
    fov: 82, intent: 'Inside the barrel on the 56 deg incline, looking uphill: the floor is level while the track climbs past the glass.',
  },
  escalator: { position: [5.0, LANDINGS.L1.y + EYE, 80.7], target: [5.6, -17.5, 66], fov: 62, intent: 'At the top of F2 looking down the flight: steps flowing away, glass balustrades, handrails, warm skirt lines.' },
  speedgates: { position: [10.9, THRESHOLD.y + EYE, 80.9], target: [8.1, THRESHOLD.y + 0.7, 87.5], fov: 62, intent: 'Threshold: the whole east fare line from the F3 landing, receding along z: satin stainless cabinets, glass leaves, the glass run to the drum wall.' },
  tickethall: { position: [-9.2, THRESHOLD.y + EYE, 80.9], target: [-5.0, THRESHOLD.y + 1.9, 93.0], fov: 72, intent: 'Threshold ticket hall from the paid side: the MERIDIAN DEEP identity on the drum wall, the west gate line, the west wayfinding totem.' },
  arrival: { position: [10.2, THRESHOLD.y + 1.7, 80.3], target: [-2.0, THRESHOLD.y + 1.2, 89.0], fov: 68, intent: 'Threshold v2: eye height on the F3 landing, looking north-west across the sky-hole annulus at the gate arc and the rib wall.' },
  overlook: { position: [OCULUS.cx, THRESHOLD.y + 1.2, OCULUS.cz - 15.8], target: [OCULUS.cx, THRESHOLD.y + 2.0, OCULUS.cz + 16], fov: 70, intent: 'Threshold v2: seated on the centre bench, looking north across the sky hole at the bridge, the gate arc and the glowing rib wall.' },
  bench: { position: [1.6, THRESHOLD.y + EYE, OCULUS.cz - 12.8], target: [0, THRESHOLD.y + 0.4, OCULUS.cz - 15.8], fov: 62, intent: 'Threshold v2 close-up: the centre stone bench on the south arc from 3 m at eye height: pale stone body, oak seat, dark foot.' },
  newel: { position: [10.2, THRESHOLD.y + 1.5, 82.3], target: [9.2, THRESHOLD.y + 0.5, 80.0], fov: 60, intent: 'Threshold v2 close-up: the Blender newel at the foot of an F3 flight from 2 m: glass ending, steel nose, handrail dive, comb.' },
  pendulum: { position: [4.9, THRESHOLD.y + EYE, 59.9], target: [0.1, THRESHOLD.y + 2.7, 56.0], fov: 74, intent: 'Centrepieces: the Foucault pendulum on the south arc, its cable running up past landing L2 toward the dome, the compass rose and pegs inside the brass rail.' },
  pendulumpegs: { position: [1.5, THRESHOLD.y + 1.3, 57.9], target: [0.1, THRESHOLD.y + 0.12, 56.0], fov: 52, intent: 'Centrepieces close-up: the bob over the rose, the ring of brass pegs, those already struck lying outward.' },
  flapboard: { position: [1.2, THRESHOLD.y + EYE, 81.6], target: [0, THRESHOLD.y + 3.4, 92.5], fov: 62, intent: 'Centrepieces: the split-flap departure board over the station name, seen from the bridge across the gate arc.' },
  flapboardclose: { position: [-1.9, THRESHOLD.y + EYE, 88.9], target: [-2.0, THRESHOLD.y + 4.85, 92.4], fov: 58, intent: 'Centrepieces close-up: flaps, axles, blades and lamp trough of the departure board from the unpaid side of the gates.' },
  citymodel: { position: [6.6, THRESHOLD.y + EYE, 67.0], target: [12.6, THRESHOLD.y + 0.75, 64.0], fov: 66, intent: 'Centrepieces: the east half of the bronze city under glass, the three lines glowing under its streets.' },
  cityclose: { position: [8.75, THRESHOLD.y + EYE, 64.0], target: [10.4, THRESHOLD.y + 1.12, 62.35], fov: 56, intent: 'Centrepieces close-up: the Grand Hall and train shed over the interchange, the Deco towers standing over them, lit windows.' },
  citytrains: { position: [8.0, THRESHOLD.y + 1.05, 65.6], target: [10.9, THRESHOLD.y + 0.66, 62.9], fov: 52, intent: 'Centrepieces: under the street plate, the three lines as glass rods at their depths with the live trains as points of light.' },
  centrepieces: { position: [0, THRESHOLD.y + 4.2, 80.6], target: [0, THRESHOLD.y + 1.6, 58], fov: 66, intent: 'Centrepieces in context: across the sky hole to the pendulum on the axis between the two halves of the city.' },
  disc: { position: [OCULUS.cx, DISC.topY + EYE, OCULUS.cz + 2.9], target: [OCULUS.cx, DISC.topY + 0.7, OCULUS.cz - 2.4], fov: 76, intent: 'Standing in the glass car at the hall: medallion and glass floor, crown and dome overhead, both sets of doors open to the gangway.' },
  discpedestaltop: { position: [0.15, EYE - 0.12, 67.85], target: [-0.98, 0.72, 69.55], fov: 50, intent: 'Grand Hall gangway: fluted dark-bronze and brass bridge call pedestal on the right-hand side, clear of the glass parapet.' },
  discpedestalbot: { position: [-0.55, VESPER.topY + EYE - 0.18, 67.85], target: [-1.78, VESPER.topY + 0.72, 70.00], fov: 50, intent: 'The Crossing (-70 m): ultra-slim 2035 brushed-stainless blade pedestal on the right-hand side of the dark stone collar beside the curved glass well gate.' },
  discinterior: { position: [OCULUS.cx, -34 + 1.65, OCULUS.cz + 2.68], target: [OCULUS.cx, -34 + 1.18, OCULUS.cz - 2.4], fov: 82, intent: 'Inside the Oculus Mega Lift just below the Buried Sky (-34 m): compass star, glass floor ring, north crescent bench, both live glass display blades, Helm lectern and overhead kinetic dome ring.' },
  discscreen: { position: [OCULUS.cx - 1.446, -34 + 1.46, OCULUS.cz - 0.967], target: [OCULUS.cx - 2.677, -34 + 1.46, OCULUS.cz - 1.789], fov: 50, intent: 'Close-up of live screen0 ("THE CENTURY CROSSING") staged at -34 m showing the -32 m Buried Sky datum and 2035 local clock transition.' },
  dischall: { position: [-8.6, EYE, 51.5], target: [0.8, 5.2, 76], fov: 66, intent: 'The glass enclosure of the Sinking Floor in the restored hall: a white 2035 machine under the vault, standing in the bronze ring of the oculus.' },
  discglass: { position: [0.35, EYE, 65.4], target: [0, 1.62, OCULUS.cz], fov: 66, intent: 'On the hall gangway: the glass car docked in its enclosure, both sets of doors open, gear and racks over the doorway, a pair of sheaves on every post.' },
  discglassaway: { position: [0.35, EYE, 65.4], target: [0, 1.62, OCULUS.cz], fov: 66, intent: 'The same view with the disc away at the Crossing: doors shut, chain weights up, ropes running down beside the empty tube.' },
  discdrive: { position: [0.7, EYE, 67.6], target: [-0.15, 2.3, 70.2], fov: 56, intent: 'At the glass doors, half open: the gear between its two racks, hangers on the track, the hoist head on its post.' },
  dischoist: { position: [-7.4, 3.3, 69], target: [-3.7, 2.6, 72.2], fov: 46, intent: 'Rim machinery close-up: twin sheaves, line shaft with its joints, reduction gear and chain of the west weight.' },
  discclamp: { position: [-1.7, 1.2, 69.7], target: [-2.72, 0.24, 71.3], fov: 40, intent: 'Docking close-up beside the gangway: pin down and claws closed on the lug of the south-west guide arm, ropes in their anchor.' },
  discsleeve: { position: [0, LANDINGS.L2.y + EYE, 60.8], target: [0, -5.5, OCULUS.cz], fov: 60, intent: 'From L2 below: the disc sliding out of the foot of the glass sleeve into the open shaft between the masts.' },
  discsleeveside: { position: [-9, LANDINGS.L1.y + EYE, 81.5], target: [0, -7.2, OCULUS.cz], fov: 62, intent: 'From L1: the ringed glass sleeve hanging from the hall floor, the disc half out of its foot, chain weights on its sides.' },
  capsuledeep: { position: [3.4, MERIDIAN.topY + EYE, 86.2], target: [-0.2, MERIDIAN.topY + 5.2, OCULUS.cz], fov: 60, intent: 'From the Meridian deck: the glass car coming down out of the buried sky between its masts.' },
  capsule: { position: [3.4, LANDINGS.L2.y + EYE, 60.6], target: [0, -14.4, OCULUS.cz], fov: 60, intent: 'From L2: the glass car gliding between the white masts in mid-shaft, crown lit, the shaft visible through its floor.' },
  capsulefloor: { position: [OCULUS.cx, -13 + EYE, OCULUS.cz + 2.3], target: [OCULUS.cx, -13.4, OCULUS.cz - 1.5], fov: 78, intent: 'Riding: inside the glass car, looking down through the glass ring in the floor at the shaft falling away.' },
  discslot: { position: [-4.75, -3.95, 75.55], target: [-2.85, -4.72, 76.95], fov: 50, intent: 'Close-up in the shaft: a guide arm running down its slot in the glass, ropes and docking lug on the arm, satin rings.' },
  midride: { position: [2.2, LANDINGS.L2.y + EYE, 61.7], target: [-0.2, -13.4, OCULUS.cz], fov: 74, intent: 'From L2: the Sinking Floor on its way down between the four white masts, guide arms on the rails, the light lines bright around it.' },
  guidearm: { position: [1.2, -14.3, 79.9], target: [2.75, -13.35, 76.6], fov: 44, intent: 'Mid-ride close-up from below: a guide arm reaching from the disc rim to its roller carriage on the mast rail, the lit bronze underside.' },
  mast: { position: [-5.5, MERIDIAN.topY + EYE, 81.6], target: [-3.5, MERIDIAN.topY + 1.35, 77.4], fov: 58, intent: 'Meridian deck, close on the north-west mast: counterweight on its rails, stone kerb and pad, guide slot through the well glass.' },
  docked: { position: [-2.6, VESPER.topY + EYE, 64.8], target: [0.6, VESPER.topY + 0.3, OCULUS.cz - 1.5], fov: 66, intent: 'Crossing floor: the disc docked in its stone collar, gate leaves open, cradle in the gap, masts on their plinths.' },
  validator: { position: [-0.55, 1.62, 62.55], target: [-1.55, 0.72, HALL_VALIDATOR.z], fov: 52, intent: 'Hall gangway: the bronze scan stele beside the rim gate.' },
  lifts: { position: [-11.2, THRESHOLD.y + EYE, 71.5], target: [-17, -25.6, 77], fov: 62, intent: 'Threshold: the two glass lift tubes on their white spines, rising to the glass machine rooms with the rope sheaves.' },
  lift: { position: [-17.78, -39.5 + EYE, 74.38], target: [10, -45.5, 69.5], fov: 76, intent: 'Inside the south glass capsule lift descending out of the buried sky: white onyx depth gauge and champagne frame foreground, buried noon sky overhead, Meridian bridge, sunlit cavern and Crossing floor spreading beyond.' },
  twin: { position: [-17.55, -52.5 + EYE, 73.65], target: [-15.8, -49.5, 80.5], fov: 68, intent: 'Inside the descending glass capsule lift looking across at the empty twin cabin gliding past in its ringed glass tube, warm ceiling halo glowing against the sunlit cavern.' },
  liftlobby: { position: [-14.0, THRESHOLD.y + EYE, 76.4], target: [-17.4, THRESHOLD.y + 2.3, 80.4], fov: 70, intent: 'Lift lobby: the north lift docked with open doors, its sling and ropes, the white spine and its glass guard, the machine room above.' },
  liftsky: { position: [-11.2, MERIDIAN.topY + 0.6, 85.6], target: [-17.2, -38.2, 77.0], fov: 60, intent: 'Beside the Meridian bridge: both cabins hanging in the shafts under the sky, undersides glowing, counterweights and white spines beside them.' },
  liftroom: { position: [-13.3, -24.3, 76.2], target: [-17.1, -24.85, 73.1], fov: 56, intent: 'Machine room of the south lift: the spoked rope sheave on its bearings, motor, brake disc, ropes dropping to the car and the counterweight.' },
  liftup: { position: [-13.9, VESPER.topY + 1.55, 76.3], target: [-16.8, -55.5, 73.6], fov: 72, intent: 'On the glass floor looking up the shafts: the lit lens under the cabin coming down, the white spine and its counterweight.' },
  wellglass: { position: [-6.6, MERIDIAN.topY + EYE, 67.3], target: [0.2, MERIDIAN.topY + 0.75, OCULUS.cz], fov: 62, intent: 'Meridian deck: the disc well in glass taller than a person, one round stone collar carrying the glass and the four masts.' },
  wellgate: { position: [-3.2, VESPER.topY + EYE, 65.5], target: [0, VESPER.topY + 0.75, OCULUS.cz - 3.2], fov: 62, intent: 'Crossing floor: 2035 Monolith circular ultra-clear glass well ring and curved sliding glass leaves in slim stainless frames (closed while the disc is docked above).' },
  deep: { position: [-35, HALCYON.topY + EYE, 59], target: [0, HALCYON.topY + 1, 94], intent: 'Along the Halcyon platform diagonal.' },
  halcyon: (() => {
    // On the south-east lane just east of the lift landings, looking east along the hall: the planted island with benches facing outward,
    // the warm oak slat ceiling and its light lines, the dappled-light art ribbon on the left wall.
    const [px, pz] = halcyonPoint(1.0, -3.6), [tx, tz] = halcyonPoint(34, 0.8);
    return { position: [px, HALCYON.topY + EYE, pz] as Vec3, target: [tx, HALCYON.topY + 1.6, tz] as Vec3, fov: 66, intent: 'Halcyon after the makeover: planted central island with benches facing outward, warm slatted oak ceiling with recessed light lines, the slow dappled-light art wall.' };
  })(),
  halcyonads: (() => {
    // SW end of Halcyon platform looking across Track 0 through the clear glass PSD at the 3 recessed NW editorial vitrines (Leica, Omega, Apple).
    const [px, pz] = halcyonPoint(-43.2, -0.6), [tx, tz] = halcyonPoint(-36.0, 10.0);
    return { position: [px, HALCYON.topY + EYE, pz] as Vec3, target: [tx, HALCYON.topY + 1.45, tz] as Vec3, fov: 64, intent: 'Halcyon SW end looking across Track 0 at the recessed Leica, Omega and Apple backlit architectural vitrines.' };
  })(),
  halcyonend: (() => {
    // SW end plaza of Halcyon platform looking straight over the glass balustrade at the Hollow Bay hero vitrine between the two tunnel portals.
    const [px, pz] = halcyonPoint(-42.5, 0.0), [tx, tz] = halcyonPoint(-55.0, 0.0);
    return { position: [px, HALCYON.topY + EYE, pz] as Vec3, target: [tx, HALCYON.topY + 2.0, tz] as Vec3, fov: 62, intent: 'Halcyon SW end balustrade looking straight at the recessed Hollow Bay hero poster between the two tunnel portals.' };
  })(),
  // The Baths (src/world/metro/baths): hall-local (s, t) through bathsView.
  bathsentry: bathsView([33.5, HALCYON.topY + EYE, -3.2], [44.6, HALCYON.topY + 2.5, 5.2], 64, 'Halcyon, the quiet end of the island: the stacked-stone stair and its bridge reaching over the track into a dark slot in the wall, the fluted glass beside it.'),
  bathsslot: bathsView([43.75, BATHS.entry.deckY + EYE, 4.6], [43.75, BATHS.entry.deckY + 1.1, 14], 64, 'On the bridge over the Halcyon track: the dark slot in the pale wall, under its light line, and the stone passage behind it.'),
  baths: bathsView([36.6, BATHS.room.floorY + EYE, 15.6], [16, BATHS.room.floorY + 1.0, 13.6], 72, 'Arriving at the foot of the inner stair: the long pool against the fluted glass, monoliths, light slots, the valve wall at the far end.'),
  bathspool: bathsView([29.6, BATHS.room.floorY + 1.25, 16.3], [22.5, BATHS.room.floorY - 0.4, 12.4], 58, 'Close over the long pool: lit from below, depth, the glass mirrored in still water.'),
  bathstrain: bathsView([12.4, BATHS.room.floorY + 1.25, 17.7], [21.5, BATHS.room.floorY + 1.0, 10], 70, 'From the stone bench across the long pool: a Halcyon train slides past behind the fluted glass and in the water.'),
  bathssteam: bathsView([15.4, BATHS.room.terraceY + EYE, 25.6], [28.5, BATHS.room.terraceY + 1.0, 20.8], 72, 'On the terrace: the second pool and its slab bridge in steam, daylight down the back wall.'),
  bathshot: bathsView([13.0, BATHS.room.terraceY + EYE, 20.7], [8.0, BATHS.room.terraceY + 0.1, 23.8], 74, 'Inside the hot chamber: the small amber pool, one slot of daylight in thick steam.'),
  bathsplatform: bathsView([25.4, HALCYON.topY + EYE, 1.9], [20.6, HALCYON.topY + 1.35, 10], 62, 'From the Halcyon platform across the track: steam and warm pool light behind the reeds.'),
  bathsreserve: bathsView([22.4, BATHS.room.floorY + EYE, 17.5], [5, BATHS.room.floorY + 1.0, 15.2], 66, 'Reserve mode: level staffs lit, valves turned, amber water, thick steam.'),
  train: {
    position: [45.2, VESPER.topY + EYE, 66.8],
    target: [20.0, VESPER.railY + 2.35, VESPER.trackZ[0] + 0.3],
    fov: 58,
    intent: 'On the Crossing floor beside the Vesper screen doors with a mirror train dwelling and doors open, looking along its nose, flank and open saloon toward the Meridian bridge.',
  },
  // One stopped train per line (staged in world/metro.ts), from its nose and from inside. Vesper runs two designs in turn, and the train staged
  // here is the first of its track, the classic; the garden train is the next one in. Trains stop centred on the platform, 40.75 m each way.
  trainmeridian: { position: [14.6, MERIDIAN.railY + 3.3, 25.2], target: [10.3, MERIDIAN.railY + 1.9, 38], fov: 50, intent: 'Beside the south end of the Meridian bridge: the view train at the platform, long raked nose, glass running up over the roof.' },
  trainvesper: { position: [45.4, VESPER.railY + 2.3, 60.7], target: [36.5, VESPER.railY + 2.0, VESPER.trackZ[0] + 0.3], fov: 62, intent: 'Beside the Vesper track: the classic train, satin aluminium, one domed pane in a line of light, jade stripe. After it the garden train, cream over sage, with one oval pane.' },
  trainhalcyon: (() => {
    const [px, pz] = halcyonPoint(45.7, 8.3), [tx, tz] = halcyonPoint(36.0, 6.2);
    return { position: [px, HALCYON.railY + 2.3, pz] as Vec3, target: [tx, HALCYON.railY + 1.95, tz] as Vec3, fov: 62, intent: 'In the Halcyon hall ahead of the night express: split screen, bronze flutes and lamps on a near-black body.' };
  })(),
  cabinmeridian: { position: [MERIDIAN.trackX[1], MERIDIAN.railY + 2.75, 62], target: [MERIDIAN.trackX[1] + 0.3, MERIDIAN.railY + 2.55, 45], fov: 78, intent: 'Inside the Meridian: pairs of seats looking out, glass overhead to a slim lit spine, the cavern sky above.' },
  cabinvesper: { position: [14, VESPER.railY + 2.7, VESPER.trackZ[0]], target: [30, VESPER.railY + 2.25, VESPER.trackZ[0] - 0.25], fov: 74, intent: 'Inside the classic Vesper train: pale vault with two light lines, piped charcoal benches, champagne rails, a hairline of light down the floor, forest outside. The next train is the garden train in timber and green.' },
  cabinhalcyon: (() => {
    const [px, pz] = halcyonPoint(12, HALCYON.trackOffset), [tx, tz] = halcyonPoint(28, HALCYON.trackOffset - 0.3);
    return { position: [px, HALCYON.railY + 2.7, pz] as Vec3, target: [tx, HALCYON.railY + 2.1, tz] as Vec3, fov: 74, intent: 'Inside the Halcyon: dark panels, oxblood leather wing seats in pairs, table lamps, bronze ribs across a low coffered ceiling.' };
  })(),
  bridgesouth: { position: [4.6, MERIDIAN.topY + EYE, 34.4], target: [-1.2, MERIDIAN.topY + 0.2, 26], fov: 66, intent: 'Meridian deck, south end: stone kerb, clear glass and oak rail, the canopy walk leaving between two stone posts.' },
  bridgef5: { position: [2.6, MERIDIAN.topY + EYE, 116.8], target: [6.6, MERIDIAN.topY + 0.1, 110], fov: 62, intent: 'Meridian deck: the F5 opening, guarded on every side and across the gap between the two units.' },
  belly: { position: [22, VESPER.topY + EYE, 70], target: [-4, MERIDIAN.topY - 1, 74], fov: 62, intent: 'From the Crossing floor: the ribbed warm-white belly of the Meridian bridge, slots under both tracks, the ring round the disc well.' },
  bellytrain: { position: [19, VESPER.topY + EYE, 60.8 + 5], target: [5, MERIDIAN.topY - 1, 84], fov: 66, intent: 'From the Crossing floor as a Meridian train runs in: the belly lines lit ahead of it, its underside passing over the slots.' },
  droplets: {
    position: [-2.5, MERIDIAN.topY + EYE, 105.0],
    target: [-23.0, -33.2, 74.0],
    fov: 66,
    intent: 'From the Meridian island near its north end looking up and outward across the champagne kinetic droplet ceiling with the buried noon sky behind it and the eclipse at the upper-right frame edge.',
  },
  canopy: {
    // On the canopy walk's 1:12 descent beside the floating bridge, looking along it through the east treetops.
    position: [14.6, -42.0 - (36 - 26.8) / 12 + EYE, 36],
    target: [15.2, -44.2, 58],
    fov: 62,
    intent: 'On the canopy walk among the treetops beside the Meridian bridge, looking along the deck to the viewing platform.',
  },
  boardwalk: {
    // On the east boardwalk where it bends into the south nave arm, looking ahead along the path among trunks and ferns.
    ...(() => {
      const st = boardwalkPlan(1).path!.stations;
      const a = st[58]!, b = st[72]!;
      return { position: [a.x, a.y + EYE, a.z] as Vec3, target: [b.x, b.y + 1.1, b.z] as Vec3 };
    })(),
    fov: 66,
    intent: 'On the forest boardwalk winding between the trunks and ferns under the floating bridge.',
  },
  platformlife: { position: [3.2, MERIDIAN.topY + EYE, 40], target: [-1.5, MERIDIAN.topY + 0.6, 78], fov: 62, intent: 'Meridian island life: bench-planters with oak seats and ferns down the centre, the coffee pod, leaning rails, help points, fire cabinets and charging pillars between the doors, the tactile strip and light line along the screen doors.' },
  waitinglounge: { position: [-6.4, MERIDIAN.topY + EYE, 96.5], target: [-0.4, MERIDIAN.topY + 0.9, 105], fov: 60, intent: 'Meridian island north half: the frameless glass waiting lounge with oak benches, planted corner and warm cove, and a bench-planter beyond.' },
  walkbridge: {
    // On the footbridge landing at the Crossing floor end looking over the glazed bridge across the Vesper track.
    position: [boardwalkPlan(1).pads[0]!.x, BOARDWALK.bridgeY + EYE, boardwalkPlan(1).pads[0]!.z - 0.6],
    target: [56.2, BOARDWALK.bridgeY + 1.0, 56],
    fov: 70,
    intent: 'On the glazed footbridge over the Vesper track: full-height laminated screens, oak deck, the forest beyond.',
  },
  koi: {
    // On the east boardwalk where it passes the koi pond (5 m off the water), looking across the stepping stones at the koi, lily pads and the stream mouth.
    ...(() => {
      const st = boardwalkPlan(1).path!.stations;
      const a = st.reduce((best, q) => (Math.abs(q.z - 47.4) < Math.abs(best.z - 47.4) ? q : best), st[0]!);
      return { position: [a.x, a.y + EYE, a.z] as Vec3, target: [STREAM.pond.cx - 0.6, STREAM.level.pond - 0.1, STREAM.pond.cz - 0.4] as Vec3 };
    })(),
    fov: 60,
    intent: 'From the forest boardwalk over the dark koi pond: stepping stones in the foreground, slow koi under the surface, lily pads and lotus, the stream winding in from the transept beyond.',
  },
  // Flagship phase-0 lab (local z 0..14 runs south to north from LAB.zMin; the stair is at the far end).
  labroom: {
    position: [-0.1, EYE, LAB.zMin + 0.9],
    target: [0.5, 2.2, LAB.zMin + 13],
    fov: 74,
    intent: 'Flagship lab, Deck 1: standing at the near end looking along the double-height void to the stair, gallery and landing.',
  },
  labgallery: {
    position: [-1.8, flagshipDeckY(2) + LAB.floorLift + EYE, LAB.zMin + 12.6],
    target: [0.6, 0.6, LAB.zMin + 2.5],
    fov: 74,
    intent: 'Flagship lab: on the Deck-2 gallery behind the glass balustrade, looking down into the void.',
  },
  labwindow: {
    position: [-4.5, EYE, LAB.zMin + 7.6],
    target: [0.8, 1.3, LAB.zMin + 12.0],
    fov: 62,
    intent: 'Flagship lab: on platform FW outside the west window ribbon, looking in through the glass.',
  },
  // Flagship Phase 3: the Deck-2 Promenade (world = train-local + (0, -1.1, noseZ) while docked)
  promenade: {
    position: [-1.75, flagshipDeckY(2) + EYE, FLAGSHIP.noseZ + 8 * 28.6 + 3.5],
    target: [-1.2, flagshipDeckY(2) + 1.45, FLAGSHIP.noseZ + 8 * 28.6 + 24],
    fov: 70,
    intent: 'Flagship Promenade, Deck 2 mid-train (Dining II) looking aft: travertine and the green runner, walnut-panelled inboard wall with numbered doors, the glass strip overhead, windows on the right.',
  },
  promenadejoint: {
    position: [-1.95, flagshipDeckY(2) + EYE, FLAGSHIP.noseZ + 5 * 28.6 - 6.5],
    target: [-1.0, flagshipDeckY(2) + 1.3, FLAGSHIP.noseZ + 5 * 28.6 + 8],
    fov: 70,
    intent: 'Flagship Promenade at the Spa | Grove joint: floor, runner, panels, handrail and ceiling run on without a seam as the walk opens onto the Grove gallery.',
  },
  promenadebridge: {
    position: [-1.7, flagshipDeckY(2) + EYE, FLAGSHIP.noseZ + 6 * 28.6 + 2.9],
    target: [1.4, flagshipDeckY(2) + 1.3, FLAGSHIP.noseZ + 6 * 28.6 + 11.4],
    fov: 72,
    intent: 'Flagship Promenade crossing the Atrium: the bridge along the west glass, the floating stair coming level beside it and climbing on to the gallery under the glass roof.',
  },
  promenadebay: {
    // Dining II's banquette recess (local z ~244.4)
    position: [-2.25, flagshipDeckY(2) + 1.15, FLAGSHIP.noseZ + 241.0],
    target: [0.2, flagshipDeckY(2) + 0.75, FLAGSHIP.noseZ + 245.4],
    fov: 66,
    intent: 'Flagship Promenade at sitting height: a panelled bay off the walk with a cognac leather banquette, side table and glowing reading lamp, facing the windows.',
  },
  // Ghost Station (y -10, behind the void wall at landing L1)
  ghostgrille: { position: [9.2, -10 + (79.82 - 76) * Math.tan(Math.PI / 6) + EYE, 76], target: [7.8, -8.2, 92], fov: 62, intent: 'Riding F1 down: the bronze grille in the carved stone band, an amber vaulted platform and a wooden car behind it.' },
  ghostgrilleup: { position: [7.0, -20 + (78.4 - 62.5) * Math.tan(Math.PI / 6) + EYE, 78.4], target: [7.5, -7.9, 92], fov: 62, intent: 'Riding F2 up, about to step onto L1: the lit platform straight ahead through the grille.' },
  ghostdoor: { position: [15.9, -10 + EYE, 80.75], target: [18.42, -8.72, 81.85], fov: 60, intent: 'East end of L1: plain carved stone, a hairline seam and a small engraved emblem.' },
  ghostdooropen: { position: [15.9, -10 + EYE, 80.75], target: [18.42, -8.72, 81.85], fov: 60, intent: 'The same wall with the stone plug drawn back into the rock and the lit passage behind.' },
  ghostpassage: { position: [19.75, -10 + EYE, 83.2], target: [16.6, -8.75, 94.5], fov: 66, intent: 'Inside the passage: low tiled barrel, gas brackets, amber light at the far end.' },
  ghostplatform: { position: [10.9, -10 + EYE, 96.1], target: [7.6, -8.5, 118], fov: 68, intent: 'The whole platform from its south end: tiled vault, pendants, the wooden car, bunks along the wall.' },
  ghostvault: { position: [9.3, -8.2, 117.8], target: [7.2, -4.7, 122.4], fov: 52, intent: 'The Guastavino herringbone, a glazed rib and a painted-over skylight, close up.' },
  ghostcar: { position: [11.4, -10 + EYE, 101.6], target: [5.4, -8.8, 109], fov: 60, intent: 'The wooden car of 1910 at the platform, doors slid back, first-aid post lettering.' },
  ghostcarinside: { position: [5.35, -10 + EYE, 105.6], target: [5.95, -8.95, 114], fov: 70, intent: 'Inside the car: cots, dressing cabinet and wash stand opposite the rattan seat, under three gas globes.' },
  ghostbunks: { position: [9.7, -10 + 1.6, 108.9], target: [12.9, -8.95, 113.4], fov: 62, intent: 'Three-tier bunks made up with blankets, coats and hats on the hooks between the rows.' },
  ghostcanteen: { position: [10.55, -10 + 1.55, 125.3], target: [12.1, -9.2, 129.6], fov: 58, intent: 'The canteen table as it was left: cups, teapot, cards and the Courier of 14 January 1941.' },
  ghosthistory: { position: [10.75, -10 + 1.66, 145.75], target: [13.05, -8.42, 146.35], fov: 66, intent: 'Three panels on the platform wall: 1910, 1962, 2035.' },
  ghostmap: { position: [11.45, -10 + 1.62, 102.1], target: [13.05, -8.44, 102.33], fov: 52, intent: 'The shelter map: the plan, and an old service way going north and down.' },
  ghosttunnel: { position: [8.75, -10 + EYE, 150.6], target: [10.1, -8.95, 154.6], fov: 58, intent: 'North end: a riveted iron door ajar on darkness, sandbags beside it.' },
  ghostnorth: { position: [9.2, -10 + EYE, 150.8], target: [7.6, -8.7, 122], fov: 66, intent: 'Looking back south along the platform to the grille and the void beyond it.' },
  // the Grove (local z 143..171)
  grovebridge: {
    position: [-1.62, flagshipDeckY(2) + EYE, FLAGSHIP.noseZ + 167.9],
    target: [0.0, flagshipDeckY(2) + 2.3, FLAGSHIP.noseZ + 159.5],
    fov: 66,
    intent: 'Flagship Grove from the Promenade bridge, looking forward: the maple passing the glass balustrade and arching over the walk, tier above tier to the glass roof, the living wall closing the far end.',
  },
  grovefloor: {
    position: [0.55, flagshipDeckY(1) + EYE, FLAGSHIP.noseZ + 171.0],
    target: [0.62, flagshipDeckY(1) + 3.0, FLAGSHIP.noseZ + 162],
    fov: 66,
    intent: 'Flagship Grove at Deck 1, coming in from the Atrium: the pool and the stone runnel winding forward to the living wall, the maple rising from its carved planter beside the bridge.',
  },
  groveroof: {
    // leaning over the footbridge's north parapet, over the Grove
    position: [1.7, FOOTBRIDGE.deckTopY + EYE, FOOTBRIDGE.zMax + 0.3],
    target: [-0.05, 6.6, FLAGSHIP.noseZ + 163.4],
    fov: 58,
    intent: 'From the station footbridge down through the glass roof of the Grove: the crown of the maple right under the glass, the bridge and the garden below it.',
  },
  // Flagship Phase 3: the Grand Atrium and the Trunk Room (section local z 171.6..199.6, portals at 185.6)
  atriumentry: {
    position: [0.75, EYE - 0.1, atriumZ + 2.3],
    target: [0.5, 3.3, atriumZ - 9.6],
    fov: 80,
    intent: 'Two steps in from the portals: the compass underfoot, the walnut ribbon of the stair leaving the floor on the right, sweeping round over the lounge and back overhead, three decks of light, the Grove beyond.',
  },
  atriumstair: {
    position: [0.0, EYE - 0.25, atriumZ - 11.6],
    target: [1.0, 4.2, atriumZ - 3.4],
    fov: 78,
    intent: 'From beside the tea table at the Grove end looking back at the floating stair: one walnut ribbon leaving the floor by the compass, turning in the air onto the bridge and climbing on, three opal globes down its eye, the Trunk Room beyond.',
  },
  trunkroom: {
    position: [-0.9, EYE - 0.1, atriumZ + 4.6],
    target: [1.0, 1.0, atriumZ + 10.4],
    fov: 68,
    intent: 'Just inside the Trunk Room: walnut racks of leather, canvas and brass steamer trunks either side, the birdcage trolley in the aisle, low sun through the flank glass.',
  },
  // Restored Grandeur upstairs platforms overhaul
  platwest: {
    position: [-20.8, EYE, 108.8],
    target: [-20.0, 1.55, 142.0],
    fov: 60,
    intent: 'Island A entrance (Platforms 1-2): split-flap departure totem, coffee cart, floral planters, sunlit Conservatory Waiting Pavilion beyond.',
  },
  plateast: {
    position: [21.3, EYE, 108.4],
    target: [20.1, 1.48, 130.0],
    fov: 62,
    intent: 'Island C entrance (Platforms 3-4): full split-flap departure totem framed with margin, planter island, carriage markers, Porter Booth ahead.',
  },
  platfw: {
    position: [-5.2, EYE, 122.0],
    target: [-5.6, 1.85, 185.0],
    fov: 60,
    intent: 'Flagship West Sun Promenade: cream travertine inlay, low ocean-liner pier rail, Flagship flank, Departure Terrace and palm urns.',
  },
  platfe: {
    position: [5.2, EYE, 126.8],
    target: [6.8, 1.48, 165.0],
    fov: 58,
    intent: 'Flagship East Porter & Arrival Gallery: past THE BOW plaque looking down charcoal-slate floor, Heritage Vitrine, luggage cart and bollards.',
  },
  platpavwest: {
    position: [-20.0, EYE, 141.5],
    target: [-20.0, 1.9, 160.0],
    fov: 62,
    intent: 'Approaching the sunlit Conservatory Waiting Pavilion on Island A: cream limestone wainscot, vaulted iron-and-glass skylight, open walk-through aisle.',
  },
  platpaveast: {
    position: [20.0, EYE, 286.5],
    target: [20.0, 2.0, 305.0],
    fov: 62,
    intent: 'Approaching the Overnight Sleeper Waiting Room on Island C: dark verde-marble and cast-iron lantern glow, open walk-through aisle.',
  },
  platcanopy: {
    position: [-5.4, EYE, 352.0],
    target: [-6.0, 3.2, 412.0],
    fov: 62,
    intent: 'Shed-to-sky threshold on FW at z=360: glazed arched bays transitioning into bronze pergola louvres casting golden-hour stripes.',
  },
  platbelvedere: {
    position: [-5.4, EYE, 526.0],
    target: [-7.0, 1.25, 543.5],
    fov: 60,
    intent: 'The FW Belvedere observation terrace at the northern tip: curved limestone balustrade, cypress urns, viewing telescope and golden tracks.',
  },
  platatriumarch: {
    position: [-7.2, EYE, atriumZ - 8.4],
    target: [-3.95, 2.95, atriumZ],
    fov: 62,
    intent: 'Grand Atrium ceremonial boarding portico on FW: soaring bronze-and-glass arch, hanging chandelier, oxblood carpet runner and lectern.',
  },
  platporter: {
    position: [18.6, EYE, 155.6],
    target: [20.1, 1.5, 162.2],
    fov: 58,
    intent: 'Island C Porter Booth front service window: dark iron-and-mahogany kiosk, glowing green lamp, copper kettle, mail trolleys nearby.',
  },
  platluggage: {
    position: [5.6, EYE, 311.5],
    target: [8.2, 1.25, 322.5],
    fov: 58,
    intent: 'Flagship East luggage staging bay north of the Atrium portal: birdcage brass luggage carts, Customs Desk and Heritage Vitrine beyond.',
  },
  platportalclear: {
    position: [-3.3, EYE, atriumZ - 7.8],
    target: [-3.42, 2.25, atriumZ],
    fov: 52,
    intent: 'Side-angle clearance shot proving generous open air between the freestanding Atrium portal arch and the Flagship hull.',
  },
  platcustoms: {
    position: [5.45, EYE - 0.08, 329.2],
    target: [8.45, 1.18, 332.2],
    fov: 54,
    intent: 'Close-up of the FE Customs Desk: walnut panelling, steamer trunks, brass balance scale, manifest ledger, Heritage Vitrine beyond.',
  },
  platbarriereast: {
    position: [17.5, EYE - 0.1, 124.2],
    target: [15.35, 1.32, 129.18],
    fov: 54,
    intent: 'Close-up of Platforms 3-4 tall cast-iron windbreak barrier, arched transom filigree, sculpted timetable pier and PBR slate floor.',
  },
};

/** Parses `?cam=` (or `?walk=`: the same place, but standing there with the controls live) from a query string; returns null if absent or unknown. */
export function parsePreset(search: string, key: 'cam' | 'walk' = 'cam'): PresetName | null {
  const v = new URLSearchParams(search).get(key);
  return v && (PRESET_NAMES as readonly string[]).includes(v) ? (v as PresetName) : null;
}

/** Where a preset's camera stands and what it looks at. */
export const presetPose = (name: PresetName): { readonly position: Vec3; readonly target: Vec3 } => PRESETS[name];

export function applyPreset(camera: THREE.PerspectiveCamera, name: PresetName): void {
  const p = PRESETS[name];
  camera.position.set(...p.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(p.target[0], p.target[1], p.target[2]);
  if (p.fov !== undefined && camera.fov !== p.fov) {
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
  }
}
