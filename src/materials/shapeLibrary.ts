import * as THREE from 'three';
import type { MaterialLibrary, PBRMaterial } from '../core/types';
import { applyWorldUVs, tileSize } from './library';

/** The library for work that only makes shapes (core/farm): real tile sizes and UV projection, one blank material for every name. */
const blank = new THREE.MeshStandardMaterial();
export const shapeLibrary: MaterialLibrary = { get: () => blank as PBRMaterial, tileSize, applyWorldUVs, ready: Promise.resolve(), estimatedTextureMB: () => 0 };
