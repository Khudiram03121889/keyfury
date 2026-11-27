import * as THREE from 'three';

export interface ArenaTextureSet {
  flagstoneMap: THREE.CanvasTexture;
  flagstoneBump: THREE.CanvasTexture;
  flagstoneRoughness: THREE.CanvasTexture;
  medallionMap: THREE.CanvasTexture;
  medallionBump: THREE.CanvasTexture;
  stoneBlockMap: THREE.CanvasTexture;
  stoneBlockBump: THREE.CanvasTexture;
  sculptedStoneMap: THREE.CanvasTexture;
  sculptedStoneBump: THREE.CanvasTexture;
  bronzeMap: THREE.CanvasTexture;
  bronzeRoughness: THREE.CanvasTexture;
  bannerMap: THREE.CanvasTexture;
  softGlowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createFlagstoneTextures(maxAniso: number) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;

  // Dark mortar base
  cCtx.fillStyle = '#2d272c';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#f0f0f0';
  rCtx.fillRect(0, 0, size, size);

  const rand = seededRand(40491);
  const rows = 8;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const cols = 4 + (r % 2);
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.45);

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const gap = 3.2;
      const bx = x + gap;
      const by = y + gap;
      const bw = colW - gap * 2;
      const bh = rowH - gap * 2;

      // Moody weathered slate-sandstone flagstones matching Floor (Arena) #6E6A6E in twilight
      const tone = 74 + Math.floor(rand() * 28);
      const warmShift = Math.floor((rand() - 0.35) * 14);
      const rCh = Math.min(255, tone + warmShift + 3);
      const gCh = Math.min(255, tone + Math.floor(warmShift * 0.4) - 2);
      const bCh = Math.min(255, tone - Math.floor(warmShift * 0.2) + 8);

      cCtx.fillStyle = `rgb(${rCh},${gCh},${bCh})`;
      cCtx.fillRect(bx, by, bw, bh);

      // Subtle bevel highlight
      cCtx.strokeStyle = `rgba(218, 178, 138, ${0.11 + rand() * 0.08})`;
      cCtx.lineWidth = 1.5;
      cCtx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);

      // Bump height per stone
      const bVal = 165 + Math.floor(rand() * 55);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(bx, by, bw, bh);

      // Roughness per stone (polished worn centers catch sunset reflection!)
      const roughVal = 72 + Math.floor(rand() * 68);
      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rCtx.fillRect(bx, by, bw, bh);

      // Weathering speckles & micro-pits
      for (let s = 0; s < 18; s++) {
        const sx = bx + rand() * bw;
        const sy = by + rand() * bh;
        const sr = 1 + rand() * 3.5;
        const dark = rand() > 0.45;
        cCtx.fillStyle = dark
          ? `rgba(38, 32, 42, ${0.12 + rand() * 0.16})`
          : `rgba(210, 185, 160, ${0.08 + rand() * 0.1})`;
        cCtx.beginPath();
        cCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        cCtx.fill();

        bCtx.fillStyle = dark ? 'rgba(60,60,60,0.35)' : 'rgba(235,235,235,0.25)';
        bCtx.fillRect(sx, sy, sr, sr);
      }

      // Occasional stone crack
      if (rand() > 0.65) {
        const cx1 = bx + rand() * bw;
        const cy1 = by + rand() * bh;
        const cx2 = cx1 + (rand() - 0.5) * 32;
        const cy2 = cy1 + (rand() - 0.5) * 24;
        cCtx.strokeStyle = 'rgba(32, 26, 35, 0.55)';
        cCtx.lineWidth = 1.1;
        cCtx.beginPath();
        cCtx.moveTo(cx1, cy1);
        cCtx.lineTo((cx1 + cx2) * 0.5 + 3, (cy1 + cy2) * 0.5 - 2);
        cCtx.lineTo(cx2, cy2);
        cCtx.stroke();

        bCtx.strokeStyle = 'rgba(20, 20, 20, 0.8)';
        bCtx.lineWidth = 1.4;
        bCtx.beginPath();
        bCtx.moveTo(cx1, cy1);
        bCtx.lineTo(cx2, cy2);
        bCtx.stroke();
      }
    }
  }

  return {
    flagstoneMap: configureTexture(new THREE.CanvasTexture(colorCanvas), true, maxAniso, 8, 3.2),
    flagstoneBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAniso, 8, 3.2),
    flagstoneRoughness: configureTexture(new THREE.CanvasTexture(roughCanvas), false, maxAniso, 8, 3.2),
  };
}

function createMedallionTextures(maxAniso: number) {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.48;

  cCtx.clearRect(0, 0, size, size);
  bCtx.fillStyle = '#000000';
  bCtx.fillRect(0, 0, size, size);

  // Base circular stone slab
  const baseGrad = cCtx.createRadialGradient(cx, cy, maxR * 0.05, cx, cy, maxR);
  baseGrad.addColorStop(0, '#9d8774');
  baseGrad.addColorStop(0.55, '#7e6e6a');
  baseGrad.addColorStop(0.85, '#6a5d5f');
  baseGrad.addColorStop(1, '#4f454a');

  cCtx.fillStyle = baseGrad;
  cCtx.beginPath();
  cCtx.arc(cx, cy, maxR, 0, Math.PI * 2);
  cCtx.fill();

  bCtx.fillStyle = '#b4b4b4';
  bCtx.beginPath();
  bCtx.arc(cx, cy, maxR, 0, Math.PI * 2);
  bCtx.fill();

  // Concentric carved rings matching the Arena Center Medallion in View A & Top Overview
  const ringFractions = [0.98, 0.92, 0.84, 0.72, 0.64, 0.50, 0.42, 0.28, 0.16];
  ringFractions.forEach((f, idx) => {
    const rad = maxR * f;
    // Deep shadow groove
    cCtx.strokeStyle = idx % 2 === 0 ? '#2b2228' : '#b88f5a';
    cCtx.lineWidth = idx % 2 === 0 ? 7 : 3.5;
    cCtx.beginPath();
    cCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    cCtx.stroke();

    // Raised stone rim next to groove
    cCtx.strokeStyle = 'rgba(224, 194, 152, 0.35)';
    cCtx.lineWidth = 2.5;
    cCtx.beginPath();
    cCtx.arc(cx, cy, rad - 4, 0, Math.PI * 2);
    cCtx.stroke();

    bCtx.strokeStyle = idx % 2 === 0 ? '#202020' : '#f0f0f0';
    bCtx.lineWidth = idx % 2 === 0 ? 8 : 5;
    bCtx.beginPath();
    bCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    bCtx.stroke();
  });

  // Radial masonry wedges & ancient futuristic glyph segments
  const drawRadialBlocks = (rInner: number, rOuter: number, count: number, accentGold: boolean) => {
    for (let i = 0; i < count; i++) {
      const a0 = (i / count) * Math.PI * 2;
      const a1 = ((i + 0.86) / count) * Math.PI * 2;

      cCtx.strokeStyle = '#2a2026';
      cCtx.lineWidth = 4;
      cCtx.beginPath();
      cCtx.moveTo(cx + Math.cos(a0) * rInner, cy + Math.sin(a0) * rInner);
      cCtx.lineTo(cx + Math.cos(a0) * rOuter, cy + Math.sin(a0) * rOuter);
      cCtx.stroke();

      bCtx.strokeStyle = '#1d1d1d';
      bCtx.lineWidth = 5;
      bCtx.beginPath();
      bCtx.moveTo(cx + Math.cos(a0) * rInner, cy + Math.sin(a0) * rInner);
      bCtx.lineTo(cx + Math.cos(a0) * rOuter, cy + Math.sin(a0) * rOuter);
      bCtx.stroke();

      if (accentGold) {
        const am = (a0 + a1) * 0.5;
        const rm = (rInner + rOuter) * 0.5;
        cCtx.strokeStyle = 'rgba(205, 156, 86, 0.58)';
        cCtx.lineWidth = 2.5;
        cCtx.beginPath();
        cCtx.arc(cx, cy, rm, a0 + 0.04, a1 - 0.04);
        cCtx.stroke();

        // Geometric chevron notch
        cCtx.fillStyle = 'rgba(218, 170, 96, 0.42)';
        cCtx.beginPath();
        cCtx.arc(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, 5, 0, Math.PI * 2);
        cCtx.fill();

        bCtx.fillStyle = '#e5e5e5';
        bCtx.beginPath();
        bCtx.arc(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, 6, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  };

  drawRadialBlocks(maxR * 0.72, maxR * 0.92, 24, true);
  drawRadialBlocks(maxR * 0.42, maxR * 0.64, 16, true);
  drawRadialBlocks(maxR * 0.16, maxR * 0.42, 8, false);

  // Central 12-point sunburst relief
  cCtx.save();
  cCtx.translate(cx, cy);
  for (let i = 0; i < 12; i++) {
    cCtx.rotate((Math.PI * 2) / 12);
    cCtx.fillStyle = i % 2 === 0 ? '#be9256' : '#8e745c';
    cCtx.beginPath();
    cCtx.moveTo(-6, maxR * 0.04);
    cCtx.lineTo(0, maxR * 0.25);
    cCtx.lineTo(6, maxR * 0.04);
    cCtx.closePath();
    cCtx.fill();
  }
  cCtx.restore();

  // Weathering dust & cracks across medallion
  const rand = seededRand(8129);
  for (let i = 0; i < 180; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * maxR * 0.95;
    const px = cx + Math.cos(ang) * dist;
    const py = cy + Math.sin(ang) * dist;
    const rad = 2 + rand() * 9;
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(42,33,40,0.14)' : 'rgba(218,184,142,0.11)';
    cCtx.beginPath();
    cCtx.arc(px, py, rad, 0, Math.PI * 2);
    cCtx.fill();
  }

  const medallionMap = new THREE.CanvasTexture(colorCanvas);
  medallionMap.colorSpace = THREE.SRGBColorSpace;
  medallionMap.anisotropy = Math.max(1, maxAniso);

  const medallionBump = new THREE.CanvasTexture(bumpCanvas);
  medallionBump.colorSpace = THREE.NoColorSpace;
  medallionBump.anisotropy = Math.max(1, maxAniso);

  return { medallionMap, medallionBump };
}

function createStoneBlockTextures(maxAniso: number) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#3b2e28';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1f1f1f';
  bCtx.fillRect(0, 0, size, size);

  const rand = seededRand(7721);
  const rows = 8;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const pad = 2.5;
      const bw = colW - pad * 2;
      const bh = rowH - pad * 2;

      // Warm weathered ochre-taupe ancient temple sandstone (#7A5C44 - #9A7D60)
      const baseR = 114 + Math.floor(rand() * 28);
      const baseG = 94 + Math.floor(rand() * 24);
      const baseB = 76 + Math.floor(rand() * 18);

      const grad = cCtx.createLinearGradient(x, y, x, y + bh);
      grad.addColorStop(0, `rgb(${baseR + 10},${baseG + 8},${baseB + 6})`);
      grad.addColorStop(1, `rgb(${baseR - 18},${baseG - 16},${baseB - 12})`);
      cCtx.fillStyle = grad;
      cCtx.fillRect(x + pad, y + pad, bw, bh);

      // Carved decorative relief band on alternating courses
      if (r % 3 === 1) {
        cCtx.strokeStyle = 'rgba(65, 48, 38, 0.45)';
        cCtx.lineWidth = 2;
        cCtx.strokeRect(x + pad + 8, y + pad + 8, bw - 16, bh - 16);
      }

      const bVal = 175 + Math.floor(rand() * 55);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(x + pad, y + pad, bw, bh);

      // Subtle moss / mineral staining
      if (rand() > 0.72) {
        cCtx.fillStyle = `rgba(54, 92, 46, ${0.18 + rand() * 0.16})`;
        cCtx.fillRect(x + pad, y + pad, bw * (0.25 + rand() * 0.45), bh * 0.35);
      }

      // Grain speckles
      for (let k = 0; k < 22; k++) {
        const px = x + pad + rand() * bw;
        const py = y + pad + rand() * bh;
        const sz = 1 + rand() * 2.5;
        cCtx.fillStyle = rand() > 0.5 ? 'rgba(40,28,22,0.18)' : 'rgba(235,205,172,0.14)';
        cCtx.fillRect(px, py, sz, sz);
        bCtx.fillStyle = rand() > 0.5 ? 'rgba(90,90,90,0.4)' : 'rgba(240,240,240,0.3)';
        bCtx.fillRect(px, py, sz, sz);
      }
    }
  }

  return {
    stoneBlockMap: configureTexture(new THREE.CanvasTexture(colorCanvas), true, maxAniso, 2, 2),
    stoneBlockBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAniso, 2, 2),
  };
}

function createBronzeTextures(maxAniso: number) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = roughCanvas.width = size;
  colorCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;

  const grad = cCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#7c5734');
  grad.addColorStop(0.35, '#b6854d');
  grad.addColorStop(0.65, '#8e6338');
  grad.addColorStop(1, '#5d4229');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#5c5c5c';
  rCtx.fillRect(0, 0, size, size);

  const rand = seededRand(9923);
  // Horizontal lathe-turned decorative ridges & subtle antique verdigris patina
  for (let y = 0; y < size; y += 3) {
    cCtx.fillStyle = y % 24 < 4 ? 'rgba(235, 192, 120, 0.25)' : 'rgba(42, 28, 16, 0.14)';
    cCtx.fillRect(0, y, size, 1.5);
  }
  for (let i = 0; i < 60; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 14;
    cCtx.fillStyle = rand() > 0.72 ? 'rgba(66, 114, 96, 0.2)' : 'rgba(68, 44, 24, 0.16)';
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    rCtx.fillStyle = rand() > 0.5 ? 'rgba(160,160,160,0.35)' : 'rgba(55,55,55,0.35)';
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  return {
    bronzeMap: configureTexture(new THREE.CanvasTexture(colorCanvas), true, maxAniso, 2, 1),
    bronzeRoughness: configureTexture(new THREE.CanvasTexture(roughCanvas), false, maxAniso, 2, 1),
  };
}

function createBannerTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich crimson woven silk/linen gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#8d161d');
  grad.addColorStop(0.5, '#a81e27');
  grad.addColorStop(1, '#6f1118');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle fabric weave lines
  ctx.strokeStyle = 'rgba(255, 190, 140, 0.04)';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Ornate gold double border
  ctx.strokeStyle = '#dfb057';
  ctx.lineWidth = 10;
  ctx.strokeRect(26, 26, w - 52, h - 110);
  ctx.strokeStyle = '#996a29';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 42, w - 84, h - 142);

  // Corner geometric knot motifs
  const drawCorner = (cx: number, cy: number) => {
    ctx.strokeStyle = '#e8bd6a';
    ctx.lineWidth = 4;
    ctx.strokeRect(cx - 18, cy - 18, 36, 36);
    ctx.fillStyle = '#e8bd6a';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCorner(70, 70);
  drawCorner(w - 70, 70);
  drawCorner(70, h - 150);
  drawCorner(w - 70, h - 150);

  // Central Radiant Golden Sun Emblem matching Key Asset: Banner
  const sx = w * 0.5;
  const sy = h * 0.44;
  ctx.save();
  ctx.translate(sx, sy);

  // 16 alternating long & short rays
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 16);
    const isLong = i % 2 === 0;
    const tipY = isLong ? -170 : -118;
    const baseW = isLong ? 14 : 9;
    ctx.fillStyle = isLong ? '#efc46c' : '#c9933c';
    ctx.beginPath();
    ctx.moveTo(-baseW, -54);
    ctx.lineTo(0, tipY);
    ctx.lineTo(baseW, -54);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Concentric sun rings
  ctx.strokeStyle = '#f2cc7c';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#8b161e';
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#e8ba62';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f5d284';
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lower vertical spear ornament
  ctx.strokeStyle = '#e6b860';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(sx, sy + 185);
  ctx.lineTo(sx, h - 155);
  ctx.stroke();

  // Weathered bottom patina
  const dirt = ctx.createLinearGradient(0, h * 0.72, 0, h);
  dirt.addColorStop(0, 'rgba(30, 10, 12, 0)');
  dirt.addColorStop(1, 'rgba(26, 12, 14, 0.45)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    2,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSculptedSandstoneTextures(maxAniso: number) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Monolithic warm weathered sandstone base (no brick seams)
  const baseGrad = cCtx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#aa8e6e');
  baseGrad.addColorStop(0.5, '#997c5e');
  baseGrad.addColorStop(1, '#85694e');
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  const rand = seededRand(53177);

  // Subtle natural sedimentary sandstone strata veins
  for (let i = 0; i < 42; i++) {
    const y = rand() * size;
    const h = 4 + rand() * 14;
    const warm = rand() > 0.45;
    cCtx.fillStyle = warm
      ? `rgba(218, 186, 142, ${0.06 + rand() * 0.08})`
      : `rgba(62, 46, 36, ${0.07 + rand() * 0.09})`;
    cCtx.fillRect(0, y, size, h);
    bCtx.fillStyle = warm ? 'rgba(175,175,175,0.16)' : 'rgba(95,95,95,0.18)';
    bCtx.fillRect(0, y, size, h);
  }

  // Organic weathered stone mottling & aged crevice patina
  for (let i = 0; i < 320; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 26;
    const roll = rand();
    if (roll < 0.48) {
      cCtx.fillStyle = `rgba(68, 52, 42, ${0.05 + rand() * 0.09})`;
      bCtx.fillStyle = `rgba(80, 80, 80, ${0.08 + rand() * 0.12})`;
    } else if (roll < 0.88) {
      cCtx.fillStyle = `rgba(216, 184, 146, ${0.05 + rand() * 0.08})`;
      bCtx.fillStyle = `rgba(185, 185, 185, ${0.08 + rand() * 0.12})`;
    } else {
      // Faint ancient olive-moss weathering stain
      cCtx.fillStyle = `rgba(74, 96, 56, ${0.08 + rand() * 0.09})`;
      bCtx.fillStyle = 'rgba(125,125,125,0.1)';
    }
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine mineral sandstone speckles & carved chisel grain
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2.2;
    const dark = rand() > 0.45;
    cCtx.fillStyle = dark ? 'rgba(42,30,22,0.18)' : 'rgba(235,212,178,0.15)';
    cCtx.fillRect(x, y, s, s);
    bCtx.fillStyle = dark ? 'rgba(55,55,55,0.28)' : 'rgba(220,220,220,0.24)';
    bCtx.fillRect(x, y, s, s);
  }

  // Delicate weathered hairline fissures
  for (let i = 0; i < 14; i++) {
    let cx = rand() * size;
    let cy = rand() * size;
    cCtx.strokeStyle = 'rgba(48, 35, 28, 0.34)';
    cCtx.lineWidth = 1.1;
    bCtx.strokeStyle = 'rgba(30, 30, 30, 0.55)';
    bCtx.lineWidth = 1.4;
    cCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 4; seg++) {
      cx += (rand() - 0.5) * 44;
      cy += (rand() - 0.5) * 44;
      cCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  return {
    sculptedStoneMap: configureTexture(new THREE.CanvasTexture(colorCanvas), true, maxAniso, 1.5, 1.5),
    sculptedStoneBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAniso, 1.5, 1.5),
  };
}

export function createArenaTextureSet(maxAnisotropy: number): ArenaTextureSet {
  const flagstones = createFlagstoneTextures(maxAnisotropy);
  const medallion = createMedallionTextures(maxAnisotropy);
  const stone = createStoneBlockTextures(maxAnisotropy);
  const sculptedStone = createSculptedSandstoneTextures(maxAnisotropy);
  const bronze = createBronzeTextures(maxAnisotropy);
  const bannerMap = createBannerTexture(maxAnisotropy);
  const softGlowMap = createSoftGlowTexture();

  const all: THREE.Texture[] = [
    flagstones.flagstoneMap,
    flagstones.flagstoneBump,
    flagstones.flagstoneRoughness,
    medallion.medallionMap,
    medallion.medallionBump,
    stone.stoneBlockMap,
    stone.stoneBlockBump,
    sculptedStone.sculptedStoneMap,
    sculptedStone.sculptedStoneBump,
    bronze.bronzeMap,
    bronze.bronzeRoughness,
    bannerMap,
    softGlowMap,
  ];

  return {
    ...flagstones,
    ...medallion,
    ...stone,
    ...sculptedStone,
    ...bronze,
    bannerMap,
    softGlowMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
