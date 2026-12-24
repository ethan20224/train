import * as THREE from 'three';

/**
 * A repeating, mipmapped texture for RGBA texels with the first row on top: what a canvas holding them would upload, without the canvas. It is
 * made empty, so materials can be put together before the texels are there; nothing may be drawn with it until `fillPixels`.
 */
export function pixelTexture(size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(null, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = t.flipY = true;
  t.unpackAlignment = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
export function fillPixels(t: THREE.DataTexture, data: Uint8ClampedArray<ArrayBuffer>): void {
  t.image = { data: new Uint8Array(data.buffer, data.byteOffset, data.length), width: t.image.width, height: t.image.height };
  t.needsUpdate = true;
}
