import * as THREE from 'three';

export interface ProceduralTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  chevronSignRightMap: THREE.CanvasTexture;
  chevronSignLeftMap: THREE.CanvasTexture;
  checkeredMap: THREE.CanvasTexture;
  grassDirtMap: THREE.CanvasTexture;
  shoulderMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  smokeParticleMap: THREE.CanvasTexture;
  sparkParticleMap: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const anisotropy = Math.max(1, Math.min(maxAnisotropy, 16));

  // 1. Weathered Asphalt Albedo + Specular Roughness (deep rich charcoal-slate contrast)
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 512;
  asphaltCanvas.height = 512;
  const actx = asphaltCanvas.getContext('2d')!;

  actx.fillStyle = '#14171f';
  actx.fillRect(0, 0, 512, 512);

  // Subtle weathered tire tracks & dark center groove
  const grooveGrad = actx.createLinearGradient(0, 0, 512, 0);
  grooveGrad.addColorStop(0.0, 'rgba(8, 10, 14, 0.4)');
  grooveGrad.addColorStop(0.18, 'rgba(18, 21, 28, 0.05)');
  grooveGrad.addColorStop(0.32, 'rgba(7, 9, 12, 0.3)');
  grooveGrad.addColorStop(0.5, 'rgba(22, 26, 34, 0.0)');
  grooveGrad.addColorStop(0.68, 'rgba(7, 9, 12, 0.3)');
  grooveGrad.addColorStop(0.82, 'rgba(18, 21, 28, 0.05)');
  grooveGrad.addColorStop(1.0, 'rgba(8, 10, 14, 0.4)');
  actx.fillStyle = grooveGrad;
  actx.fillRect(0, 0, 512, 512);

  // Aggregate mineral speckles
  for (let i = 0; i < 18000; i++) {
    const x = (i * 73) % 512;
    const y = ((i * 197) + Math.floor(i / 512) * 37) % 512;
    const shade = 18 + (i % 24);
    actx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
    actx.fillRect(x, y, 2, 2);
  }

  // Crisp edge white racing lines (calibrated off-white to avoid bloom clipping)
  actx.fillStyle = 'rgba(210, 218, 228, 0.88)';
  actx.fillRect(18, 0, 9, 512);
  actx.fillRect(485, 0, 9, 512);

  // Center dashed amber racing divider
  actx.fillStyle = 'rgba(225, 168, 28, 0.78)';
  for (let y = 16; y < 512; y += 128) {
    actx.fillRect(252, y, 8, 68);
  }

  const asphaltMap = configureTexture(new THREE.CanvasTexture(asphaltCanvas), anisotropy, true, 1, 1);

  // Asphalt roughness map
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#787878';
  rctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#525252';
  rctx.fillRect(58, 0, 38, 256);
  rctx.fillRect(160, 0, 38, 256);
  for (let i = 0; i < 5000; i++) {
    const x = (i * 53) % 256;
    const y = (i * 131) % 256;
    const v = 70 + (i % 70);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(x, y, 2, 2);
  }
  const asphaltRoughnessMap = configureTexture(new THREE.CanvasTexture(roughCanvas), anisotropy, false, 1, 1);

  // 2. Red-and-White Apex Curb Texture (calibrated matte-satin contrast)
  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 128;
  curbCanvas.height = 256;
  const cctx = curbCanvas.getContext('2d')!;
  cctx.fillStyle = '#b91c1c';
  cctx.fillRect(0, 0, 128, 128);
  cctx.fillStyle = '#cbd5e1';
  cctx.fillRect(0, 128, 128, 128);
  cctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  for (let i = 0; i < 400; i++) {
    cctx.fillRect((i * 41) % 128, (i * 89) % 256, 3, 2);
  }
  const curbMap = configureTexture(new THREE.CanvasTexture(curbCanvas), anisotropy, true, 1, 1);

  // 3. Glowing Yellow & Black Chevron Turn Warning Signs (Right & Left)
  const buildChevronTex = (dir: 'left' | 'right') => {
    const chevCanvas = document.createElement('canvas');
    chevCanvas.width = 256;
    chevCanvas.height = 128;
    const chctx = chevCanvas.getContext('2d')!;
    chctx.fillStyle = '#0f172a';
    chctx.fillRect(0, 0, 256, 128);
    chctx.strokeStyle = '#facc15';
    chctx.lineWidth = 8;
    chctx.strokeRect(4, 4, 248, 120);
    chctx.fillStyle = '#facc15';
    for (const offsetX of [36, 134]) {
      chctx.beginPath();
      if (dir === 'right') {
        chctx.moveTo(offsetX, 18);
        chctx.lineTo(offsetX + 46, 18);
        chctx.lineTo(offsetX + 90, 64);
        chctx.lineTo(offsetX + 46, 110);
        chctx.lineTo(offsetX, 110);
        chctx.lineTo(offsetX + 44, 64);
      } else {
        chctx.moveTo(offsetX + 90, 18);
        chctx.lineTo(offsetX + 44, 18);
        chctx.lineTo(offsetX, 64);
        chctx.lineTo(offsetX + 44, 110);
        chctx.lineTo(offsetX + 90, 110);
        chctx.lineTo(offsetX + 46, 64);
      }
      chctx.closePath();
      chctx.fill();
    }
    const tex = configureTexture(new THREE.CanvasTexture(chevCanvas), anisotropy, true, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  const chevronSignRightMap = buildChevronTex('right');
  const chevronSignLeftMap = buildChevronTex('left');

  // 4. Checkered Start/Finish Line
  const chkCanvas = document.createElement('canvas');
  chkCanvas.width = 512;
  chkCanvas.height = 128;
  const kctx = chkCanvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      kctx.fillStyle = (r + c) % 2 === 0 ? '#cbd5e1' : '#0f172a';
      kctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const checkeredMap = configureTexture(new THREE.CanvasTexture(chkCanvas), anisotropy, true, 1, 1);

  // 5. Terrain Surface Texture
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 512;
  grassCanvas.height = 512;
  const gctx = grassCanvas.getContext('2d')!;
  gctx.fillStyle = '#7c8a6e';
  gctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const x = (i * 97) % 512;
    const y = (i * 223) % 512;
    const pick = i % 3;
    gctx.fillStyle =
      pick === 0 ? 'rgba(255, 255, 255, 0.14)' : pick === 1 ? 'rgba(30, 35, 25, 0.18)' : 'rgba(110, 95, 70, 0.14)';
    gctx.fillRect(x, y, 3, 3);
  }
  const grassDirtMap = configureTexture(new THREE.CanvasTexture(grassCanvas), anisotropy, true, 48, 48);

  // 6. Gravel / Dirt Shoulder Texture
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 256;
  shCanvas.height = 256;
  const sctx = shCanvas.getContext('2d')!;
  sctx.fillStyle = '#534331';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const x = (i * 67) % 256;
    const y = (i * 151) % 256;
    const tone = 62 + (i % 40);
    sctx.fillStyle = `rgb(${tone + 16}, ${tone + 4}, ${tone - 10})`;
    sctx.fillRect(x, y, 2, 2);
  }
  const shoulderMap = configureTexture(new THREE.CanvasTexture(shCanvas), anisotropy, true, 1, 1);

  // 7. Carbon Fiber Weave
  const carbCanvas = document.createElement('canvas');
  carbCanvas.width = 64;
  carbCanvas.height = 64;
  const cbctx = carbCanvas.getContext('2d')!;
  cbctx.fillStyle = '#11141c';
  cbctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      cbctx.fillStyle = (x + y) % 16 === 0 ? '#1e2330' : '#0a0c10';
      cbctx.fillRect(x, y, 4, 4);
      cbctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const carbonMap = configureTexture(new THREE.CanvasTexture(carbCanvas), anisotropy, true, 6, 6);

  // 8. Soft Radial Contact Shadow
  const shadCanvas = document.createElement('canvas');
  shadCanvas.width = 256;
  shadCanvas.height = 256;
  const shdCtx = shadCanvas.getContext('2d')!;
  const radGrad = shdCtx.createRadialGradient(128, 128, 22, 128, 128, 124);
  radGrad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  radGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.48)');
  radGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  shdCtx.fillStyle = radGrad;
  shdCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = configureTexture(new THREE.CanvasTexture(shadCanvas), 1, true, 1, 1);
  contactShadowMap.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowMap.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Smoke / Dust Soft Puff Texture
  const smkCanvas = document.createElement('canvas');
  smkCanvas.width = 128;
  smkCanvas.height = 128;
  const smCtx = smkCanvas.getContext('2d')!;
  const smGrad = smCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  smGrad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  smGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.45)');
  smGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 128, 128);
  const smokeParticleMap = configureTexture(new THREE.CanvasTexture(smkCanvas), 1, true, 1, 1);
  smokeParticleMap.wrapS = THREE.ClampToEdgeWrapping;
  smokeParticleMap.wrapT = THREE.ClampToEdgeWrapping;

  // 10. Spark Star Texture
  const spkCanvas = document.createElement('canvas');
  spkCanvas.width = 64;
  spkCanvas.height = 64;
  const spCtx = spkCanvas.getContext('2d')!;
  const spGrad = spCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  spGrad.addColorStop(0, 'rgba(255, 255, 240, 1)');
  spGrad.addColorStop(0.35, 'rgba(255, 190, 50, 0.85)');
  spGrad.addColorStop(1, 'rgba(255, 90, 0, 0.0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 64, 64);
  const sparkParticleMap = configureTexture(new THREE.CanvasTexture(spkCanvas), 1, true, 1, 1);
  sparkParticleMap.wrapS = THREE.ClampToEdgeWrapping;
  sparkParticleMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    asphaltMap,
    asphaltRoughnessMap,
    curbMap,
    chevronSignRightMap,
    chevronSignLeftMap,
    checkeredMap,
    grassDirtMap,
    shoulderMap,
    carbonMap,
    contactShadowMap,
    smokeParticleMap,
    sparkParticleMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltRoughnessMap.dispose();
      curbMap.dispose();
      chevronSignRightMap.dispose();
      chevronSignLeftMap.dispose();
      checkeredMap.dispose();
      grassDirtMap.dispose();
      shoulderMap.dispose();
      carbonMap.dispose();
      contactShadowMap.dispose();
      smokeParticleMap.dispose();
      sparkParticleMap.dispose();
    },
  };
}
