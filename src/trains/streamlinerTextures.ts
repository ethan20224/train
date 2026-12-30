import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return [c, g];
}

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// ================================================================================================
// 1910 ORIGINAL (`classic`) textures — exact restoration of 0230869
// ================================================================================================

/** 4 interior variants (2048x512): warm amber glow, lampshades, curtain edges, seat backs. Black outside the glass. */
export function classicWindowAtlas(): THREE.CanvasTexture {
  const cw = 512;
  const [c, g] = canvas(cw * 4, cw);
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  const rnd = (s: number): number => {
    const v = Math.sin(s * 127.1) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let v = 0; v < 4; v++) {
    const x0 = v * cw;
    g.save();
    g.translate(x0, 0);
    g.beginPath();
    rrect(g, 20, 36, cw - 40, cw - 72, 46);
    g.clip();
    const bg = g.createLinearGradient(0, 36, 0, cw - 36);
    bg.addColorStop(0, '#ffe2a8');
    bg.addColorStop(0.35, '#ffbd62');
    bg.addColorStop(1, '#e5832a');
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, cw);
    const cl = g.createLinearGradient(0, 36, 0, 120);
    cl.addColorStop(0, 'rgba(255,250,225,0.95)');
    cl.addColorStop(1, 'rgba(255,230,170,0)');
    g.fillStyle = cl;
    g.fillRect(0, 36, cw, 90);
    g.fillStyle = 'rgba(120,50,10,0.22)';
    g.fillRect(0, cw * 0.62, cw, cw);
    g.fillStyle = 'rgba(255,220,150,0.35)';
    for (let k = 0; k < 4; k++) g.fillRect(70 + k * 105 + rnd(v * 7 + k) * 14, 190, 4, 150);
    const lamps = v === 2 ? [0.5] : v === 1 ? [0.3] : [0.28, 0.74];
    for (const lx of lamps) {
      const X = lx * cw;
      const halo = g.createRadialGradient(X, 330, 4, X, 330, 130);
      halo.addColorStop(0, 'rgba(255,248,214,1)');
      halo.addColorStop(0.35, 'rgba(255,214,130,0.7)');
      halo.addColorStop(1, 'rgba(255,170,60,0)');
      g.fillStyle = halo;
      g.fillRect(X - 140, 200, 280, 260);
      g.fillStyle = '#8a4a14';
      g.beginPath();
      g.moveTo(X - 30, 348);
      g.lineTo(X + 30, 348);
      g.lineTo(X + 18, 395);
      g.lineTo(X - 18, 395);
      g.fill();
      g.fillStyle = '#ffe6a6';
      g.beginPath();
      g.moveTo(X - 36, 350);
      g.lineTo(X + 36, 350);
      g.lineTo(X + 52, 300);
      g.lineTo(X - 52, 300);
      g.closePath();
      g.fill();
      g.strokeStyle = '#d98a2a';
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = '#4a2810';
      g.fillRect(X - 4, 395, 8, 70);
    }
    g.fillStyle = '#4a2a14';
    rrect(g, 36, 430, 150, 110, 36);
    g.fill();
    rrect(g, cw - 190, 430, 150, 110, 36);
    g.fill();
    g.fillStyle = '#6b3b18';
    g.fillRect(150, 462, cw - 300, 14);
    const cwid = v === 3 ? 0.27 : v === 1 ? 0.18 : 0.12;
    for (const side of [0, 1]) {
      const x = side === 0 ? 0 : cw * (1 - cwid);
      const w = cw * cwid;
      const cg = g.createLinearGradient(x, 0, x + w, 0);
      cg.addColorStop(0, '#5c1710');
      cg.addColorStop(0.5, '#a23a22');
      cg.addColorStop(1, '#5c1710');
      g.fillStyle = cg;
      g.fillRect(x, 0, w, cw);
      g.fillStyle = 'rgba(30,5,0,0.4)';
      for (let k = 1; k < 5; k++) g.fillRect(x + (w * k) / 5, 0, 3, cw);
      g.fillStyle = '#e8b24a';
      g.fillRect(side === 0 ? x + w - 6 : x, 250, 6, 26);
    }
    g.fillStyle = '#7a2616';
    g.fillRect(0, 36, cw, 34);
    g.fillStyle = '#e8b24a';
    g.fillRect(0, 66, cw, 5);
    g.restore();
    g.strokeStyle = '#000';
    g.lineWidth = 10;
    rrect(g, x0 + 20, 36, cw - 40, cw - 72, 46);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

/** Gold lettering on transparent ground. Aspect 2048 x 96. */
export function classicLettersTexture(text: string): THREE.CanvasTexture {
  const [c, g] = canvas(2048, 96);
  g.clearRect(0, 0, c.width, c.height);
  const chars = [...text];
  g.font = '600 66px Didot, "Bodoni 72", "Playfair Display", Georgia, serif';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const gap = 34;
  const widths = chars.map((ch) => (ch === ' ' ? 40 : g.measureText(ch).width));
  const total = widths.reduce((a, w) => a + w + gap, 0) - gap;
  let x = (c.width - total) / 2;
  const grad = g.createLinearGradient(0, 14, 0, 82);
  grad.addColorStop(0, '#fff0a8');
  grad.addColorStop(0.45, '#e0a93a');
  grad.addColorStop(1, '#a8741c');
  g.fillStyle = grad;
  chars.forEach((ch, i) => {
    if (ch !== ' ') g.fillText(ch, x, 52);
    x += widths[i]! + gap;
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Glow atlas: left half = illuminated drumhead sign, right half = plain warm white (headlight lens). */
export function classicGlowAtlas(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = '#fff3d2';
  g.fillRect(512, 0, 512, 512);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  const R = 246;
  g.translate(256, 256);
  g.fillStyle = '#e8b23c';
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#17110a';
  g.beginPath();
  g.arc(0, 0, R - 26, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#8a6a22';
  g.lineWidth = 3;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    g.beginPath();
    g.moveTo(Math.cos(a) * 60, Math.sin(a) * 60);
    g.lineTo(Math.cos(a) * (R - 32), Math.sin(a) * (R - 32));
    g.stroke();
  }
  g.fillStyle = '#17110a';
  g.beginPath();
  g.arc(0, 0, 150, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#e8b23c';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, 150, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffe28a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 54px Didot, "Bodoni 72", Georgia, serif';
  g.fillText('GRAND', 0, -62);
  g.fillText('MERIDIAN', 0, 0);
  g.font = '600 40px Didot, "Bodoni 72", Georgia, serif';
  g.fillText('L I M I T E D', 0, 62);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Soft contact shadow: dark across x with smooth falloff, tapered at both ends. 64 (x) x 512 (z). */
export function contactShadowTexture(): THREE.CanvasTexture {
  const W = 64;
  const H = 512;
  const [c, g] = canvas(W, H);
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const ez = Math.min(1, Math.min(y, H - 1 - y) / 10);
    for (let x = 0; x < W; x++) {
      const u = Math.abs((x + 0.5) / W - 0.5) * 2;
      const core = Math.min(1, (1 - u) / 0.55);
      const a = Math.pow(core, 1.4) * 0.62 * ez * ez * (3 - 2 * ez);
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
      img.data[i + 3] = Math.round(255 * a);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ================================================================================================
// RESTORED GRANDEUR (`grand`) textures — museum-grade Art Deco materials & 1930s compartment cube
// ================================================================================================

export interface BandStop {
  /** Height in metres relative to the train frame. */
  y: number;
  hex: string;
}

/**
 * Generates a vertical livery band texture (sRGB) mapped via `v = (y - keel) / (roof - keel)`.
 * Supports crisp two-tone schemes (Orient Express burgundy/cream, Silver-Champagne/Espresso-Bronze)
 * with subtle horizontal brushed/panel variation along u so broad carriage flanks never feel CG-flat.
 */
export function grandLiveryColorMap(
  keel: number,
  roof: number,
  bands: readonly BandStop[],
  subtleBrushed = false,
): THREE.CanvasTexture {
  const W = 128;
  const H = 512;
  const [c, g] = canvas(W, H);
  const grad = g.createLinearGradient(0, H, 0, 0); // canvas bottom (y=H) = v=0 (keel), top (y=0) = v=1 (roof)
  const inv = 1 / (roof - keel);
  for (const s of bands) {
    const t = Math.max(0, Math.min(1, (s.y - keel) * inv));
    grad.addColorStop(t, s.hex);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Subtle deterministic horizontal sheet-metal grain + faint vertical rivet-seam tone shifts (no grid look)
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const hash = (n: number): number => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let y = 0; y < H; y++) {
    const streak = subtleBrushed ? (hash(y * 1.7) - 0.5) * 0.09 : (hash(y * 2.3) - 0.5) * 0.025;
    for (let x = 0; x < W; x++) {
      // Very gentle 1-tile wave so clearcoat panels breathe softly along the carriage length
      const wave = Math.sin((x / W) * Math.PI * 2) * (subtleBrushed ? 0.022 : 0.01);
      const seam = x === 0 || x === 64 ? 0.96 : 1.0;
      const mult = (1 + streak + wave) * seam;
      const i = (y * W + x) * 4;
      d[i] = Math.max(0, Math.min(255, Math.round(d[i]! * mult)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(d[i + 1]! * mult)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(d[i + 2]! * mult)));
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
}

/** Shared vertical roughness map (linear): glossy flanks (v < 0.77), satin painted roof (v > 0.78), slightly grittier keel. */
export function grandBodyRoughnessMap(keel: number, roof: number): THREE.DataTexture {
  const W = 64;
  const H = 256;
  const data = new Uint8Array(W * H * 4);
  const smooth = (a: number, b: number, v: number): number => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let row = 0; row < H; row++) {
    // DataTexture row 0 is v = 0 (keel) with default flipY = false
    const v = row / (H - 1);
    const y = keel + v * (roof - keel);
    const roofBlend = smooth(2.34, 2.52, y);
    const skirtGrime = 1 - smooth(-0.55, -0.05, y);
    // Side flanks ~0.44 of scalar (0.52 * 0.44 ≈ 0.23), roof ~0.95 (≈ 0.49), underbelly slightly matte
    const rBase = 0.44 + 0.51 * roofBlend + 0.16 * skirtGrime;
    const g = Math.max(0, Math.min(255, Math.round(rBase * 255)));
    for (let col = 0; col < W; col++) {
      const n = Math.sin((col / W) * Math.PI * 2 + row * 0.4) * 5;
      const val = Math.max(20, Math.min(255, Math.round(g + n)));
      const i = (row * W + col) * 4;
      data[i] = data[i + 1] = data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Subtle horizontal brushed metal normal map for the Silver-Champagne & Espresso-Bronze body. */
export function grandBrushNormalMap(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const hash = (n: number): number => {
    const x = Math.sin(n * 91.7 + 17.3) * 43758.5453;
    return x - Math.floor(x);
  };
  const h = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    const base = hash(j * 13.7) * 2 - 1;
    for (let i = 0; i < size; i++) {
      const drift = Math.sin((i / size) * Math.PI * 2) * 0.3;
      h[j * size + i] = base * 0.65 + (hash(j * 7.1 + Math.floor(i * 0.25)) * 2 - 1) * 0.2 + drift;
    }
  }
  const str = 0.14;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const dv = (h[((j + 1) % size) * size + i]! - h[((j - 1 + size) % size) * size + i]!) * 0.5 * str;
      const len = Math.hypot(dv, 1);
      const k = (j * size + i) * 4;
      data[k] = 128;
      data[k + 1] = Math.round(128 + (-dv / len) * 127);
      data[k + 2] = Math.round(128 + (1 / len) * 127);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface FlutedMaps {
  color: THREE.DataTexture;
  normal: THREE.DataTexture;
  roughness: THREE.DataTexture;
}

/**
 * Procedural Art Deco fluted corrugated stainless-champagne maps:
 * 10 crisp rounded horizontal flutes per tile with baked subtle trough darkening & roughness separation,
 * fully mipmapped so golden sunlight gleams cleanly without moire shimmer.
 */
export function grandFlutedMaps(): FlutedMaps {
  const W = 128;
  const H = 256;
  const RIBS = 10;
  const colorData = new Uint8Array(W * H * 4);
  const normalData = new Uint8Array(W * H * 4);
  const roughData = new Uint8Array(W * H * 4);
  const hash = (n: number): number => {
    const x = Math.sin(n * 127.1 + 73.1) * 43758.5453;
    return x - Math.floor(x);
  };

  for (let j = 0; j < H; j++) {
    const v = j / (H - 1);
    const phase = v * RIBS * Math.PI * 2;
    // Slight flat crest with crisp concave groove between ribs (authentic Budd/Dreyfuss fluted profile)
    const wave = Math.sin(phase);
    const crown = Math.pow(Math.max(0, 0.5 + 0.5 * wave), 0.7);
    const nyRaw = Math.cos(phase) * 0.62;
    const brush = (hash(j * 3.1) - 0.5) * 0.05;
    for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 4;
      const along = Math.sin((i / W) * Math.PI * 2) * 0.015;
      // Subtle warm champagne albedo shading in troughs (avoids extra uv1 attribute for aoMap)
      const cShade = Math.max(0, Math.min(1, 0.66 + 0.34 * crown + brush + along));
      colorData[k] = Math.round(218 * cShade);
      colorData[k + 1] = Math.round(205 * cShade);
      colorData[k + 2] = Math.round(180 * cShade);
      colorData[k + 3] = 255;

      const ny = nyRaw + brush * 0.35;
      const nx = along * 0.5;
      const len = Math.hypot(nx, ny, 1);
      normalData[k] = Math.round(128 + (nx / len) * 127);
      normalData[k + 1] = Math.round(128 + (-ny / len) * 127);
      normalData[k + 2] = Math.round(128 + (1 / len) * 127);
      normalData[k + 3] = 255;

      // Crowns gleam smooth (0.58 * scalar), troughs hold satin shadow (1.0 * scalar)
      const rVal = Math.max(0, Math.min(1, 1.0 - 0.42 * crown + brush * 0.4));
      const rg = Math.round(rVal * 255);
      roughData[k] = roughData[k + 1] = roughData[k + 2] = rg;
      roughData[k + 3] = 255;
    }
  }

  const finish = (data: Uint8Array, srgb: boolean): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  return {
    color: finish(colorData, true),
    normal: finish(normalData, false),
    roughness: finish(roughData, false),
  };
}

/** High-DPI embossed brass letterboard on transparent ground (2048 x 128). */
export function grandLettersTexture(text: string): THREE.CanvasTexture {
  const [c, g] = canvas(2048, 128);
  g.clearRect(0, 0, c.width, c.height);
  const chars = [...text];
  g.font = '600 74px Didot, "Bodoni 72", "Playfair Display", Georgia, serif';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const gap = 36;
  const widths = chars.map((ch) => (ch === ' ' ? 46 : g.measureText(ch).width));
  const total = widths.reduce((a, w) => a + w + gap, 0) - gap;
  const startX = (c.width - total) / 2;

  // Soft dark embossed shadow contour so bright cream (Orient Express) & silver liveries keep crisp readability
  g.fillStyle = 'rgba(18, 12, 6, 0.58)';
  let x = startX;
  chars.forEach((ch, i) => {
    if (ch !== ' ') g.fillText(ch, x + 2, 68);
    x += widths[i]! + gap;
  });

  // Metallic gold-brass bevel gradient
  const grad = g.createLinearGradient(0, 24, 0, 102);
  grad.addColorStop(0, '#fff2ba');
  grad.addColorStop(0.28, '#ecc262');
  grad.addColorStop(0.55, '#c9932e');
  grad.addColorStop(1, '#8d6118');
  g.fillStyle = grad;
  x = startX;
  chars.forEach((ch, i) => {
    if (ch !== ' ') g.fillText(ch, x, 64);
    x += widths[i]! + gap;
  });

  // Flanking Art Deco brass speed-dashes
  const dashY = 64;
  g.fillStyle = grad;
  for (let k = 0; k < 2; k++) {
    const offY = k === 0 ? -8 : 8;
    g.fillRect(Math.max(16, startX - 150), dashY + offY, 104, 4);
    g.fillRect(Math.min(c.width - 120, startX + total + 46), dashY + offY, 104, 4);
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * High-DPI Grand Glow Atlas (2048 x 1024):
 * - Left half (u 0..0.5, v 0..1): backlit Art Deco sunburst tail drumhead (`GRAND MERIDIAN LIMITED`)
 * - Top-right (u 0.5..1.0, v 0.5..1.0): radial parabolic headlamp reflector with warm tungsten core
 * - Bottom-right left (u 0.5..0.75, v 0..0.5): warm amber-gold classification marker lamp
 * - Bottom-right right (u 0.75..1.0, v 0..0.5): soft warm vestibule threshold lamp glow
 */
export function grandGlowAtlas(): THREE.CanvasTexture {
  // 1024x512 backing store with 0.5x logical transform keeps the exact 2048x1024 emblem/reflector art
  // at >520 px/m on the 0.98 m drumhead while saving 8.4 MB VRAM.
  const [c, g] = canvas(1024, 512);
  g.scale(0.5, 0.5);
  g.fillStyle = '#050403';
  g.fillRect(0, 0, 2048, 1024);

  // --- Left half: drumhead emblem (1024x1024) ---
  g.save();
  g.translate(512, 512);
  const R = 492;
  // Backlit frosted amber outer ring
  const outer = g.createRadialGradient(0, 0, R * 0.4, 0, 0, R);
  outer.addColorStop(0, '#ffe8aa');
  outer.addColorStop(0.75, '#e8b448');
  outer.addColorStop(1, '#9f6c1c');
  g.fillStyle = outer;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();

  // Deep espresso-onyx enamel medallion interior
  const enamel = g.createRadialGradient(0, 0, 30, 0, 0, R - 46);
  enamel.addColorStop(0, '#2a1c10');
  enamel.addColorStop(0.8, '#140e09');
  enamel.addColorStop(1, '#090705');
  g.fillStyle = enamel;
  g.beginPath();
  g.arc(0, 0, R - 46, 0, Math.PI * 2);
  g.fill();

  // Art Deco backlit sunburst rays alternating bold & fine
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    g.strokeStyle = i % 2 === 0 ? 'rgba(255, 212, 118, 0.85)' : 'rgba(176, 126, 40, 0.48)';
    g.lineWidth = i % 4 === 0 ? 7 : 3;
    g.beginPath();
    g.moveTo(Math.cos(a) * 290, Math.sin(a) * 290);
    g.lineTo(Math.cos(a) * (R - 58), Math.sin(a) * (R - 58));
    g.stroke();
  }

  // Concentric stepped deco rings
  for (const [rr, lw, col] of [
    [R - 58, 8, '#f0be58'],
    [320, 6, '#e5aa3b'],
    [296, 3, '#fff0b8'],
  ] as const) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.arc(0, 0, rr, 0, Math.PI * 2);
    g.stroke();
  }

  // Inner backlit frosted ivory-gold glass field behind typography
  const core = g.createRadialGradient(0, -18, 20, 0, 0, 294);
  core.addColorStop(0, '#2e1f11');
  core.addColorStop(0.68, '#1a120b');
  core.addColorStop(1, '#362312');
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, 294, 0, Math.PI * 2);
  g.fill();

  // Winged speed bars flanking center line
  g.fillStyle = '#f4c762';
  for (const dy of [-174, 174]) {
    g.fillRect(-130, dy, 260, 5);
    g.fillRect(-85, dy + (dy < 0 ? -12 : 12), 170, 4);
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff0b8';
  g.font = '700 84px Didot, "Bodoni 72", "Playfair Display", Georgia, serif';
  g.fillText('GRAND', 0, -96);
  g.fillText('MERIDIAN', 0, 2);
  g.fillStyle = '#f6cc68';
  g.font = '600 58px Didot, "Bodoni 72", Georgia, serif';
  g.fillText('L I M I T E D', 0, 102);
  g.restore();

  // --- Top-right quadrant: parabolic headlamp reflector (canvas y: 0..512 => WebGL v: 0.5..1.0) ---
  g.save();
  g.translate(1536, 256);
  const refl = g.createRadialGradient(0, 0, 16, 0, 0, 250);
  refl.addColorStop(0, '#ffffff');
  refl.addColorStop(0.18, '#fff7dc');
  refl.addColorStop(0.45, '#ffe09c');
  refl.addColorStop(0.75, '#d49d46');
  refl.addColorStop(1, '#583b16');
  g.fillStyle = refl;
  g.fillRect(-512, -256, 1024, 512);
  // Subtle concentric parabolic fresnel rings
  for (let rr = 48; rr < 245; rr += 24) {
    g.strokeStyle = 'rgba(255, 250, 228, 0.25)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, rr, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();

  // --- Bottom-right left: classification marker lamp (canvas x 1024..1536, y 512..1024 => u 0.5..0.75, v 0..0.5) ---
  g.save();
  g.translate(1280, 768);
  const mk = g.createRadialGradient(0, 0, 12, 0, 0, 240);
  mk.addColorStop(0, '#fff1b8');
  mk.addColorStop(0.45, '#f2a43c');
  mk.addColorStop(0.85, '#9e5414');
  mk.addColorStop(1, '#1a0c04');
  g.fillStyle = mk;
  g.fillRect(-256, -256, 512, 512);
  g.restore();

  // --- Bottom-right right: soft warm vestibule threshold glow (u 0.75..1.0, v 0..0.5) ---
  g.save();
  g.translate(1792, 768);
  const vg = g.createRadialGradient(0, 0, 10, 0, 0, 240);
  vg.addColorStop(0, '#ffe8b4');
  vg.addColorStop(0.55, '#c48636');
  vg.addColorStop(1, '#261808');
  g.fillStyle = vg;
  g.fillRect(-256, -256, 512, 512);
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ================================================================================================
// 1930s Art Deco Pullman Compartment Cubemap + SkinnedMesh-Safe Interior Parallax Shader
// ================================================================================================

export const COMPARTMENT_PROXY = { w: 2.2, h: 1.85, d: 2.6 } as const;
const CUBE_SIZE = 256;
type RGB = [number, number, number];

/**
 * Code-built warm 1930s Art Deco train compartment captured once into an HDR cubemap:
 * burl-walnut panelling with vertical brass inlays, cream ceiling with glowing stepped cornice cove,
 * burgundy carpet runner, twin plush velvet bench seats facing a walnut window table, pleated-silk
 * brass table lamp, framed miniature travel poster, and warm amber sconces.
 */
export function buildCompartmentCubemap(renderer: THREE.WebGLRenderer): THREE.CubeTexture {
  const { w, h, d } = COMPARTMENT_PROXY;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const mat = (c: RGB): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace),
      side: THREE.DoubleSide,
      fog: false,
    });
    mats.push(m);
    return m;
  };
  const vmat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  mats.push(vmat);

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh => {
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    scene.add(mesh);
    return mesh;
  };
  const shaded = (pw: number, ph: number, nx: number, ny: number, col: (u: number, v: number) => RGB): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(pw, ph, nx, ny);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const c = new Float32Array(uv.count * 3);
    for (let k = 0; k < uv.count; k++) c.set(col(uv.getX(k), uv.getY(k)), k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };

  // Warm burl-walnut panelling with subtle vertical brass inlay strips
  const walnut = (u: number, v: number, along: number): RGB => {
    const x = u * along;
    const panel = Math.abs((((x / 0.55) % 1) + 1) % 1 - 0.5);
    const inlay = panel > 0.465 && panel < 0.482 && v > 0.14 && v < 0.9;
    const groove = panel > 0.485 ? 0.55 : 1.0;
    const grain = 0.88 + 0.12 * Math.sin(x * 32 + Math.sin(v * 11) * 2.2);
    const lampWarm = Math.exp(-((v - 0.58) ** 2) / 0.16) * 0.45 + 0.25 * Math.pow(v, 1.8);
    if (inlay) {
      const e = 0.42 + lampWarm * 0.65;
      return [0.92 * e, 0.68 * e, 0.30 * e];
    }
    const e = (0.16 + lampWarm) * groove * grain;
    return [0.85 * e, 0.42 * e, 0.18 * e];
  };

  // Floor: deep burgundy-oxblood Pullman carpet with subtle border pool
  add(
    shaded(w, d, 16, 16, (u, v) => {
      const px = (u - 0.5) * w;
      const pz = (v - 0.5) * d;
      const pool = Math.exp(-(px * px + (pz + 0.3) ** 2) / 0.75);
      const border = Math.abs(px) > w * 0.36 || Math.abs(pz) > d * 0.36 ? 0.62 : 1.0;
      const e = (0.14 + 0.42 * pool) * border;
      return [0.68 * e, 0.18 * e, 0.16 * e];
    }),
    vmat,
    0,
    -h / 2,
    0,
  ).rotation.x = -Math.PI / 2;

  // Ceiling: warm ivory-silk with bright central Art Deco opal diffuser bar
  add(
    shaded(w, d, 16, 16, (u, v) => {
      const cx = Math.abs(u - 0.5) * 2;
      const bar = Math.exp(-(cx * cx) / 0.08);
      const edge = Math.max(cx, Math.abs(v - 0.5) * 2);
      const e = 0.36 + 0.95 * bar + 0.45 * Math.pow(edge, 3);
      return [1.0 * e, 0.74 * e, 0.44 * e];
    }),
    vmat,
    0,
    h / 2,
    0,
  ).rotation.x = Math.PI / 2;

  // Walls: corridor back wall (-z), side bulkheads (-x, +x), dim window wall (+z)
  for (const [x, z, ry, along] of [
    [0, -d / 2, 0, w],
    [-w / 2, 0, Math.PI / 2, d],
    [w / 2, 0, -Math.PI / 2, d],
    [0, d / 2, Math.PI, w],
  ] as const) {
    add(shaded(along, h, 28, 12, (u, v) => walnut(u, v, along)), vmat, x, 0, z, ry);
  }

  // Warm stepped cove strips just beneath ceiling on 3 visible walls
  const cove = mat([1.65, 1.04, 0.48]);
  for (const [x, z, ry, along] of [
    [0, -d / 2 + 0.02, 0, w],
    [-w / 2 + 0.02, 0, Math.PI / 2, d],
    [w / 2 - 0.02, 0, -Math.PI / 2, d],
  ] as const) {
    add(new THREE.PlaneGeometry(along, 0.06), cove, x, h / 2 - 0.09, z, ry);
  }

  // Framed Art Deco travel poster on back corridor wall
  add(new THREE.PlaneGeometry(0.68, 0.88), mat([0.82, 0.60, 0.28]), 0, 0.16, -d / 2 + 0.03);
  add(new THREE.PlaneGeometry(0.56, 0.74), mat([0.16, 0.24, 0.28]), 0, 0.16, -d / 2 + 0.035);
  add(new THREE.PlaneGeometry(0.36, 0.28), mat([0.92, 0.56, 0.24]), 0, 0.28, -d / 2 + 0.04);

  // Twin facing plush velvet banquette seats (oxblood/terracotta) with crisp ivory headrests
  const velvet = mat([0.46, 0.14, 0.09]);
  const velvetTop = mat([0.64, 0.22, 0.13]);
  const headrest = mat([0.92, 0.82, 0.64]);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.54, 0.34, 1.45), velvetTop, sx * (w / 2 - 0.30), -h / 2 + 0.19, -0.15);
    add(new THREE.BoxGeometry(0.16, 0.66, 1.45), velvet, sx * (w / 2 - 0.10), -h / 2 + 0.52, -0.15);
    add(new THREE.BoxGeometry(0.06, 0.22, 1.1), headrest, sx * (w / 2 - 0.19), -h / 2 + 0.70, -0.15);
  }

  // Walnut window table + crisp cream tablecloth + glowing pleated brass table lamp
  add(new THREE.BoxGeometry(0.56, 0.05, 0.92), mat([0.28, 0.14, 0.06]), 0, -h / 2 + 0.58, d / 2 - 0.65);
  add(new THREE.BoxGeometry(0.50, 0.015, 0.84), mat([0.95, 0.86, 0.70]), 0, -h / 2 + 0.612, d / 2 - 0.65);
  add(new THREE.CylinderGeometry(0.035, 0.06, 0.32, 8), mat([0.75, 0.54, 0.22]), 0, -h / 2 + 0.77, d / 2 - 0.50);
  add(new THREE.CylinderGeometry(0.12, 0.17, 0.21, 14), mat([3.4, 2.15, 1.02]), 0, -h / 2 + 0.98, d / 2 - 0.50);

  // Pair of warm brass wall sconces flanking the back travel poster
  for (const sx of [-0.62, 0.62]) {
    add(new THREE.BoxGeometry(0.08, 0.24, 0.06), mat([2.6, 1.65, 0.78]), sx, 0.26, -d / 2 + 0.05);
  }

  const rt = new THREE.WebGLCubeRenderTarget(CUBE_SIZE, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cam = new THREE.CubeCamera(0.05, 20, rt);
  scene.add(cam);
  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  cam.update(renderer, scene);
  renderer.setRenderTarget(prevTarget);
  renderer.autoClear = prevAutoClear;

  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  rt.texture.name = 'streamlinerCompartmentProxy';
  return rt.texture as THREE.CubeTexture;
}

/**
 * Adapts the Flagship's opaque parallax interior-mapping shader for our 6-bone SkinnedMesh streamliners.
 * Unlike rigid Flagship meshes, each car rotates via skinMatrix, so `aRoomTan` (per-vertex tangent along
 * which `aRoom.x` increases) is skinned through `skinMatrix` right inside `#include <skinnormal_vertex>`.
 */
export function makeStreamlinerWindowMaterial(cube: THREE.CubeTexture, gain = 0.78): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    name: 'streamlinerGrandWindows',
    color: 0x0b0806,
    metalness: 0,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    ior: 1.5,
    specularIntensity: 1.0,
    envMapIntensity: 1.45,
    transparent: false,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const uniforms = {
    uRoomCube: { value: cube },
    uRoomGain: { value: gain },
    uRoomHalf: { value: new THREE.Vector3(COMPARTMENT_PROXY.w / 2, COMPARTMENT_PROXY.h / 2, COMPARTMENT_PROXY.d / 2) },
  };
  m.userData.roomUniforms = uniforms;

  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aRoom;
        attribute vec2 aRoom2;
        attribute vec3 aRoomTan;
        varying vec4 vRoom;
        varying vec2 vRoom2;
        varying vec3 vTanZ;`,
      )
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        vec3 stRoomTan = aRoomTan;
        #ifdef USE_SKINNING
          stRoomTan = (skinMatrix * vec4(aRoomTan, 0.0)).xyz;
        #endif
        float stTanLen = length(stRoomTan);
        vTanZ = stTanLen > 1e-4 ? (mat3(modelViewMatrix) * (stRoomTan / stTanLen)) : (mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0));`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vRoom = aRoom;
        vRoom2 = aRoom2;`,
      );

    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform samplerCube uRoomCube;
        uniform float uRoomGain;
        uniform vec3 uRoomHalf;
        varying vec4 vRoom;
        varying vec2 vRoom2;
        varying vec3 vTanZ;
        float stRoomHash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (vRoom.z > 0.0) {
          float nLen = length(normal);
          vec3 N = nLen > 1e-5 ? normal / nLen : vec3(0.0, 0.0, 1.0);
          float vLen = length(vViewPosition);
          vec3 Vd = vLen > 1e-5 ? (-vViewPosition / vLen) : vec3(0.0, 0.0, -1.0);
          if (dot(N, Vd) > 0.0) N = -N;

          vec3 tRaw = vTanZ - N * dot(vTanZ, N);
          float tLen = length(tRaw);
          vec3 T = tLen > 1e-4 ? tRaw / tLen : vec3(1.0, 0.0, 0.0);

          vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec3 bRaw = upV - N * dot(upV, N) - T * dot(upV, T);
          float bLen = length(bRaw);
          vec3 B = bLen > 1e-4 ? bRaw / bLen : cross(N, T);
          if (dot(B, upV) < 0.0) B = -B;

          vec3 r = vec3(dot(Vd, T), dot(Vd, B), dot(Vd, N));
          r = sign(r + vec3(1e-7)) * max(abs(r), vec3(1e-4));

          float w = vRoom.z;
          float h = max(0.05, vRoom.w);
          float seed = stRoomHash(abs(vRoom2.x) * 19.3 + 2.7);
          float D = max(0.4, vRoom2.y);

          vec3 size = vec3(w, h, D);
          vec3 p = vec3(clamp(vRoom.x, 0.0, w), clamp(vRoom.y, 0.0, h), 0.0);
          vec3 bmin = vec3(0.0, 0.0, -D);
          vec3 bmax = vec3(size.xy, 0.0);
          vec3 t1 = (bmin - p) / r;
          vec3 t2 = (bmax - p) / r;
          vec3 tf = max(t1, t2);
          float hitT = max(0.0, min(min(tf.x, tf.y), tf.z));
          vec3 hit = p + r * hitT;
          vec3 c = vec3(size.xy * 0.5, -D * 0.5);
          vec3 q = (hit - c) / (vec3(size.xy, D) * 0.5);

          // Rotate compartment layout randomly (0 or 180 deg along corridor axis keeps window wall sense true)
          float flip = stRoomHash(seed * 7.1) < 0.5 ? -1.0 : 1.0;
          q.x *= flip;
          vec3 room = textureCube(uRoomCube, q * uRoomHalf).rgb;

          // Warm per-compartment lamp variation (some dim/intimate, some warmly lit)
          bool vestibule = vRoom2.x < 0.0;
          float lamp = vestibule ? 0.92 : mix(0.42, 1.08, stRoomHash(seed * 13.7));
          room *= lamp;

          // Pleated velvet curtains half-drawn in ~32% of carriage windows (adds organic rhythm!)
          float cu = clamp(vRoom.x / w, 0.0, 1.0);
          if (!vestibule) {
            float cr = stRoomHash(seed * 3.9);
            if (cr < 0.32) {
              float cWid = mix(0.24, 0.42, stRoomHash(seed * 8.3));
              float edgeL = smoothstep(cWid, cWid - 0.035, cu);
              float edgeR = smoothstep(cWid, cWid - 0.035, 1.0 - cu);
              float mask = cr < 0.14 ? max(edgeL, edgeR) : (cr < 0.23 ? edgeL : edgeR);
              float folds = 0.72 + 0.28 * sin(vRoom.x * 46.0);
              vec3 velvet = vec3(0.42, 0.16, 0.11) * (0.24 + 0.55 * lamp) * folds;
              // Crisp tiny brass curtain tie-band glint
              room = mix(room, velvet, mask * 0.94);
            } else {
              // Subtle top pelmet border peeking under upper bezel
              float pelmet = smoothstep(h - 0.13, h - 0.09, vRoom.y);
              vec3 pelCol = vec3(0.32, 0.11, 0.08) * (0.28 + 0.45 * lamp);
              room = mix(room, pelCol, pelmet * 0.9);
            }
          }

          float nv = clamp(-dot(N, Vd), 0.0, 1.0);
          float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
          gl_FragColor.rgb = max(vec3(0.0), room * uRoomGain * (1.0 - F) + gl_FragColor.rgb);
          gl_FragColor.a = 1.0;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'streamlinerInteriorMappedWindows';
  return m;
}
