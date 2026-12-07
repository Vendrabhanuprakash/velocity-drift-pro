import * as THREE from 'three';
import { ProceduralTextures } from './textures';
import { RacerConfig } from '../types/racing';

export interface SupercarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelMeshes: THREE.Group[]; // [FL, FR, RL, RR]
  frontWheelPivots: THREE.Group[]; // [FL, FR]
  brakeDiscMats: THREE.MeshStandardMaterial[];
  taillightMat: THREE.MeshStandardMaterial;
  nitroFlames: THREE.Mesh[];
  canopyMesh: THREE.Mesh;
  cockpitGroup?: THREE.Group;
  steeringWheel?: THREE.Group;
  dashCanvas?: HTMLCanvasElement;
  dashCtx?: CanvasRenderingContext2D;
  dashTexture?: THREE.CanvasTexture;
  updateCockpitDash?: (speedKmh: number, gear: number, nitro: number, isBoosting: boolean) => void;
  dispose: () => void;
}

export function createSupercar(
  config: RacerConfig,
  textures: ProceduralTextures,
  isSoftwareGl: boolean
): SupercarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  // Crisp, non-washed metallic car paint (roughness: 0.25, metalness: 0.7)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.colorHex),
    metalness: 0.7,
    roughness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    reflectivity: 0.85,
    envMapIntensity: 0.82,
  });

  // Matte black aero diffuser / intake recess material
  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    roughness: 0.88,
    metalness: 0.08,
    envMapIntensity: 0.35,
  });

  // Carbon-fiber weave for rear wing & side skirts
  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x161922,
    map: textures.carbonMap,
    metalness: 0.28,
    roughness: 0.4,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.6,
  });

  // Twin racing stripes (satin off-white so sunlight never blows them out)
  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbe3ee,
    metalness: 0.12,
    roughness: 0.3,
    clearcoat: 0.65,
    clearcoatRoughness: 0.15,
    envMapIntensity: 0.55,
  });

  // Dark tinted smoked glass cockpit canopy
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x04070d,
    metalness: 0.22,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: isSoftwareGl ? 0.82 : 0.9,
    envMapIntensity: 0.9,
  });

  // Crisp LED headlights & recessed red LED taillights (only these exceed bloom threshold!)
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbae6fd,
    emissiveIntensity: 3.1,
    roughness: 0.1,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff1128,
    emissive: 0xff0a1e,
    emissiveIntensity: 3.4,
    roughness: 0.12,
  });

  const chromeExhaustMat = new THREE.MeshStandardMaterial({
    color: 0xd4dde8,
    metalness: 0.95,
    roughness: 0.14,
    envMapIntensity: 1.1,
  });

  disposables.push(
    paintMat,
    matteBlackMat,
    carbonMat,
    stripeMat,
    canopyMat,
    headlightMat,
    taillightMat,
    chromeExhaustMat
  );

  // 1. Sculpted Aerodynamic Wedge Chassis (ExtrudeGeometry along X, nose at +Z)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.22, 0.22); // rear bottom
  hullShape.lineTo(2.26, 0.19);  // front splitter tip
  hullShape.lineTo(2.30, 0.30);  // aggressive front nose lip
  hullShape.lineTo(1.78, 0.53);  // sloped low hood
  hullShape.lineTo(0.88, 0.65);  // windshield base
  hullShape.lineTo(0.18, 1.02);  // sleek roofline apex
  hullShape.lineTo(-0.92, 0.95); // fastback rear louvers
  hullShape.lineTo(-1.82, 0.77); // rear decklid
  hullShape.lineTo(-2.18, 0.72); // rear tail edge
  hullShape.lineTo(-2.26, 0.34); // rear fascia
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.52,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.08,
    bevelSegments: 3,
  });
  hullGeo.center();
  hullGeo.rotateY(-Math.PI / 2);
  const mainHull = new THREE.Mesh(hullGeo, paintMat);
  mainHull.position.set(0, 0.56, 0);
  mainHull.castShadow = true;
  mainHull.receiveShadow = true;
  bodyGroup.add(mainHull);
  disposables.push(hullGeo);

  // 2. Muscular Rear Haunches & Sculpted Front Wheel Arches
  const haunchGeo = new THREE.BoxGeometry(0.32, 0.42, 1.46);
  const leftHaunch = new THREE.Mesh(haunchGeo, paintMat);
  leftHaunch.position.set(0.86, 0.55, -1.04);
  leftHaunch.rotation.z = -0.15;
  leftHaunch.castShadow = true;
  const rightHaunch = new THREE.Mesh(haunchGeo, paintMat);
  rightHaunch.position.set(-0.86, 0.55, -1.04);
  rightHaunch.rotation.z = 0.15;
  rightHaunch.castShadow = true;
  bodyGroup.add(leftHaunch, rightHaunch);

  const frontFenderGeo = new THREE.BoxGeometry(0.24, 0.32, 1.24);
  const leftFender = new THREE.Mesh(frontFenderGeo, paintMat);
  leftFender.position.set(0.84, 0.46, 1.26);
  leftFender.rotation.z = -0.14;
  leftFender.castShadow = true;
  const rightFender = new THREE.Mesh(frontFenderGeo, paintMat);
  rightFender.position.set(-0.84, 0.46, 1.26);
  rightFender.rotation.z = 0.14;
  rightFender.castShadow = true;
  bodyGroup.add(leftFender, rightFender);
  disposables.push(haunchGeo, frontFenderGeo);

  // 3. Carbon Front Splitter, Side Skirts & Matte Black Rear Diffuser with Aero Fins
  const splitterGeo = new THREE.BoxGeometry(1.94, 0.07, 0.56);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.20, 2.09);
  splitter.castShadow = true;
  bodyGroup.add(splitter);

  const skirtGeo = new THREE.BoxGeometry(1.94, 0.10, 2.34);
  const skirts = new THREE.Mesh(skirtGeo, carbonMat);
  skirts.position.set(0, 0.21, 0.05);
  bodyGroup.add(skirts);

  // Matte black rear diffuser base + 4 vertical aero strake fins
  const diffuserGeo = new THREE.BoxGeometry(1.78, 0.26, 0.36);
  const diffuser = new THREE.Mesh(diffuserGeo, matteBlackMat);
  diffuser.position.set(0, 0.28, -2.14);
  bodyGroup.add(diffuser);

  const finGeo = new THREE.BoxGeometry(0.04, 0.22, 0.30);
  for (const fx of [-0.62, -0.22, 0.22, 0.62]) {
    const fin = new THREE.Mesh(finGeo, matteBlackMat);
    fin.position.set(fx, 0.26, -2.22);
    bodyGroup.add(fin);
  }
  disposables.push(splitterGeo, skirtGeo, diffuserGeo, finGeo);

  // 4. Sculpted Side Air Intakes (Recessed Matte Vent Pocket + Body-Colored Aero Strake)
  const pocketGeo = new THREE.BoxGeometry(0.18, 0.30, 0.78);
  const strakeGeo = new THREE.BoxGeometry(0.12, 0.06, 0.54);
  for (const side of [1, -1]) {
    const pocket = new THREE.Mesh(pocketGeo, matteBlackMat);
    pocket.position.set(side * 0.88, 0.51, -0.34);
    const strake = new THREE.Mesh(strakeGeo, paintMat);
    strake.position.set(side * 0.94, 0.52, -0.28);
    strake.rotation.x = 0.08;
    bodyGroup.add(pocket, strake);
  }
  disposables.push(pocketGeo, strakeGeo);

  // 5. Twin Satin Off-White Racing Stripes on Player's Metallic Blue Supercar
  if (config.hasRacingStripes) {
    const hoodStripeGeo = new THREE.BoxGeometry(0.15, 0.025, 1.24);
    const roofStripeGeo = new THREE.BoxGeometry(0.15, 0.025, 0.86);
    const rearStripeGeo = new THREE.BoxGeometry(0.15, 0.025, 0.80);
    for (const sx of [-0.14, 0.14]) {
      const hs = new THREE.Mesh(hoodStripeGeo, stripeMat);
      hs.position.set(sx, 0.63, 1.46);
      hs.rotation.x = 0.21;
      const rs = new THREE.Mesh(roofStripeGeo, stripeMat);
      rs.position.set(sx, 1.10, -0.25);
      rs.rotation.x = -0.08;
      const bs = new THREE.Mesh(rearStripeGeo, stripeMat);
      bs.position.set(sx, 0.88, -1.48);
      bs.rotation.x = -0.18;
      bodyGroup.add(hs, rs, bs);
    }
    disposables.push(hoodStripeGeo, roofStripeGeo, rearStripeGeo);
  }

  // 6. Dark Tinted Glass Cockpit Canopy with Roof Scoop & Matte Window Trim
  const canopyGeo = new THREE.BoxGeometry(1.30, 0.40, 1.62);
  const cPos = canopyGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const py = cPos.getY(i);
    const pz = cPos.getZ(i);
    if (py > 0) {
      cPos.setX(i, cPos.getX(i) * 0.76);
      if (pz > 0) cPos.setZ(i, pz * 0.6);
      else cPos.setZ(i, pz * 0.76);
    }
  }
  canopyGeo.computeVertexNormals();
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.position.set(0, 0.94, -0.12);
  bodyGroup.add(canopyMesh);

  // Dark matte carbon roof air intake scoop
  const scoopGeo = new THREE.BoxGeometry(0.32, 0.09, 0.56);
  const scoop = new THREE.Mesh(scoopGeo, matteBlackMat);
  scoop.position.set(0, 1.13, -0.45);
  bodyGroup.add(scoop);
  disposables.push(canopyGeo, scoopGeo);

  // 7. Detailed Carbon-Fiber Rear Spoiler Wing on Dual Swan-Neck Struts
  const mainWingGeo = new THREE.BoxGeometry(1.98, 0.05, 0.32);
  const mainWing = new THREE.Mesh(mainWingGeo, carbonMat);
  mainWing.position.set(0, 1.19, -2.02);
  mainWing.rotation.x = 0.14;
  mainWing.castShadow = true;

  const upperFlapGeo = new THREE.BoxGeometry(1.94, 0.035, 0.14);
  const upperFlap = new THREE.Mesh(upperFlapGeo, carbonMat);
  upperFlap.position.set(0, 1.24, -2.14);
  upperFlap.rotation.x = 0.34;

  const endplateGeo = new THREE.BoxGeometry(0.05, 0.28, 0.44);
  const leftEndplate = new THREE.Mesh(endplateGeo, paintMat);
  leftEndplate.position.set(0.98, 1.14, -2.04);
  const rightEndplate = new THREE.Mesh(endplateGeo, paintMat);
  rightEndplate.position.set(-0.98, 1.14, -2.04);

  const strutGeo = new THREE.BoxGeometry(0.055, 0.42, 0.16);
  const leftStrut = new THREE.Mesh(strutGeo, matteBlackMat);
  leftStrut.position.set(0.42, 0.98, -1.94);
  leftStrut.rotation.x = -0.24;
  const rightStrut = new THREE.Mesh(strutGeo, matteBlackMat);
  rightStrut.position.set(-0.42, 0.98, -1.94);
  rightStrut.rotation.x = -0.24;

  bodyGroup.add(mainWing, upperFlap, leftEndplate, rightEndplate, leftStrut, rightStrut);
  disposables.push(mainWingGeo, upperFlapGeo, endplateGeo, strutGeo);

  // 8. Side Mirrors on Sculpted Stalks
  const mirrorGeo = new THREE.BoxGeometry(0.24, 0.10, 0.14);
  const leftMirror = new THREE.Mesh(mirrorGeo, carbonMat);
  leftMirror.position.set(0.96, 0.78, 0.56);
  leftMirror.rotation.y = -0.2;
  const rightMirror = new THREE.Mesh(mirrorGeo, carbonMat);
  rightMirror.position.set(-0.96, 0.78, 0.56);
  rightMirror.rotation.y = 0.2;
  bodyGroup.add(leftMirror, rightMirror);
  disposables.push(mirrorGeo);

  // 9. Recessed Matte Black Rear Fascia with Glowing Red LED Taillights & Headlights
  const rearHousingGeo = new THREE.BoxGeometry(1.74, 0.22, 0.12);
  const rearHousing = new THREE.Mesh(rearHousingGeo, matteBlackMat);
  rearHousing.position.set(0, 0.64, -2.18);
  bodyGroup.add(rearHousing);

  const hlGeo = new THREE.BoxGeometry(0.36, 0.06, 0.12);
  const leftHL = new THREE.Mesh(hlGeo, headlightMat);
  leftHL.position.set(0.62, 0.49, 2.16);
  leftHL.rotation.y = 0.28;
  const rightHL = new THREE.Mesh(hlGeo, headlightMat);
  rightHL.position.set(-0.62, 0.49, 2.16);
  rightHL.rotation.y = -0.28;

  // Recessed razor-thin glowing red LED bar + twin outer tail blades
  const tlBarGeo = new THREE.BoxGeometry(1.48, 0.045, 0.06);
  const tlBar = new THREE.Mesh(tlBarGeo, taillightMat);
  tlBar.position.set(0, 0.65, -2.23);

  const tlBladeGeo = new THREE.BoxGeometry(0.30, 0.09, 0.07);
  const leftTL = new THREE.Mesh(tlBladeGeo, taillightMat);
  leftTL.position.set(0.66, 0.65, -2.23);
  const rightTL = new THREE.Mesh(tlBladeGeo, taillightMat);
  rightTL.position.set(-0.66, 0.65, -2.23);
  bodyGroup.add(leftHL, rightHL, tlBar, leftTL, rightTL);
  disposables.push(rearHousingGeo, hlGeo, tlBarGeo, tlBladeGeo);

  // 10. Quad Chrome Exhaust Tips (Chrome outer sleeve + dark inner bore) + Nitro Flame Cones
  const pipeGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.24, 14);
  pipeGeo.rotateX(Math.PI / 2);
  const boreGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.25, 12);
  boreGeo.rotateX(Math.PI / 2);

  const flameGeo = new THREE.ConeGeometry(0.082, 0.78, 10);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.38);

  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
  });
  disposables.push(pipeGeo, boreGeo, flameGeo, flameMat);

  const nitroFlames: THREE.Mesh[] = [];
  for (const px of [-0.52, -0.35, 0.35, 0.52]) {
    const pipe = new THREE.Mesh(pipeGeo, chromeExhaustMat);
    pipe.position.set(px, 0.29, -2.24);
    const bore = new THREE.Mesh(boreGeo, matteBlackMat);
    bore.position.set(px, 0.29, -2.245);
    bodyGroup.add(pipe, bore);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(px, 0.29, -2.30);
    flame.visible = false;
    bodyGroup.add(flame);
    nitroFlames.push(flame);
  }

  // 11. Four Spinning 3D Alloy Wheels + Brake Discs
  const wheelMeshes: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const brakeDiscMats: THREE.MeshStandardMaterial[] = [];

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.88, metalness: 0.05 });

  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.2,
    envMapIntensity: 0.9,
  });

  const spokeGeo = new THREE.BoxGeometry(0.30, 0.44, 0.045);
  const discGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.06, 16);
  discGeo.rotateZ(Math.PI / 2);
  disposables.push(tireGeo, tireMat, rimGeo, rimMat, spokeGeo, discGeo);

  const wheelCoords: Array<{ x: number; y: number; z: number; isFront: boolean }> = [
    { x: 0.86, y: 0.36, z: 1.32, isFront: true },
    { x: -0.86, y: 0.36, z: 1.32, isFront: true },
    { x: 0.89, y: 0.36, z: -1.32, isFront: false },
    { x: -0.89, y: 0.36, z: -1.32, isFront: false },
  ];

  for (const wc of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wc.x, wc.y, wc.z);

    const wheel = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);

    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (s * Math.PI) / 5;
      wheel.add(spoke);
    }

    const discMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      emissive: 0xff4500,
      emissiveIntensity: 0,
      metalness: 0.85,
      roughness: 0.3,
    });
    brakeDiscMats.push(discMat);
    disposables.push(discMat);

    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.x = wc.x > 0 ? -0.04 : 0.04;
    wheel.add(tire, rim, disc);

    pivot.add(wheel);
    root.add(pivot);

    wheelMeshes.push(wheel);
    if (wc.isFront) {
      frontWheelPivots.push(pivot);
    }
  }

  // 12. Soft Radial Contact Shadow Plane
  const shadowGeo = new THREE.PlaneGeometry(2.55, 4.95);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);
  disposables.push(shadowGeo, shadowMat);

  // 13. Player First-Person Driver Cockpit Rig
  let cockpitGroup: THREE.Group | undefined;
  let steeringWheel: THREE.Group | undefined;
  let dashCanvas: HTMLCanvasElement | undefined;
  let dashCtx: CanvasRenderingContext2D | undefined;
  let dashTexture: THREE.CanvasTexture | undefined;
  let updateCockpitDash: SupercarRig['updateCockpitDash'];

  if (config.isPlayer) {
    cockpitGroup = new THREE.Group();
    cockpitGroup.visible = false;

    const dashBodyGeo = new THREE.BoxGeometry(1.26, 0.24, 0.42);
    const dashBody = new THREE.Mesh(dashBodyGeo, matteBlackMat);
    dashBody.position.set(0, 0.78, 0.46);
    cockpitGroup.add(dashBody);

    const pillarGeo = new THREE.BoxGeometry(0.065, 0.56, 0.075);
    const leftPillar = new THREE.Mesh(pillarGeo, matteBlackMat);
    leftPillar.position.set(0.56, 1.00, 0.44);
    leftPillar.rotation.set(0.68, 0, 0.12);
    const rightPillar = new THREE.Mesh(pillarGeo, matteBlackMat);
    rightPillar.position.set(-0.56, 1.00, 0.44);
    rightPillar.rotation.set(0.68, 0, -0.12);
    const roofHeaderGeo = new THREE.BoxGeometry(1.16, 0.055, 0.14);
    const roofHeader = new THREE.Mesh(roofHeaderGeo, matteBlackMat);
    roofHeader.position.set(0, 1.18, 0.22);
    cockpitGroup.add(leftPillar, rightPillar, roofHeader);

    dashCanvas = document.createElement('canvas');
    dashCanvas.width = 256;
    dashCanvas.height = 128;
    dashCtx = dashCanvas.getContext('2d')!;
    dashTexture = new THREE.CanvasTexture(dashCanvas);
    dashTexture.colorSpace = THREE.SRGBColorSpace;
    const screenGeo = new THREE.PlaneGeometry(0.32, 0.16);
    const screenMat = new THREE.MeshBasicMaterial({ map: dashTexture });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0.89, 0.31);
    screenMesh.rotation.y = Math.PI;
    screenMesh.rotation.x = 0.15;
    cockpitGroup.add(screenMesh);

    steeringWheel = new THREE.Group();
    steeringWheel.position.set(0, 0.83, 0.20);
    steeringWheel.rotation.x = 0.22;

    const wheelRimGeo = new THREE.TorusGeometry(0.145, 0.019, 10, 28);
    const wheelRim = new THREE.Mesh(wheelRimGeo, carbonMat);
    const topCenterStripeGeo = new THREE.BoxGeometry(0.025, 0.042, 0.042);
    const topCenterStripe = new THREE.Mesh(topCenterStripeGeo, headlightMat);
    topCenterStripe.position.set(0, 0.145, 0);

    const hubGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14);
    hubGeo.rotateX(Math.PI / 2);
    const hub = new THREE.Mesh(hubGeo, chromeExhaustMat);

    const hBarGeo = new THREE.BoxGeometry(0.26, 0.028, 0.02);
    const hBar = new THREE.Mesh(hBarGeo, matteBlackMat);
    const vBarGeo = new THREE.BoxGeometry(0.032, 0.13, 0.02);
    const vBar = new THREE.Mesh(vBarGeo, matteBlackMat);
    vBar.position.y = -0.065;

    steeringWheel.add(wheelRim, topCenterStripe, hub, hBar, vBar);
    cockpitGroup.add(steeringWheel);

    bodyGroup.add(cockpitGroup);
    disposables.push(
      dashBodyGeo,
      pillarGeo,
      roofHeaderGeo,
      screenGeo,
      screenMat,
      dashTexture,
      wheelRimGeo,
      topCenterStripeGeo,
      hubGeo,
      hBarGeo,
      vBarGeo
    );

    let lastDashDraw = -1;
    updateCockpitDash = (speedKmh: number, gear: number, nitro: number, isBoosting: boolean) => {
      if (!dashCtx || !dashTexture) return;
      const roundedSpeed = Math.round(speedKmh);
      const key = roundedSpeed * 100 + gear * 10 + Math.round(nitro / 5) + (isBoosting ? 1 : 0);
      if (key === lastDashDraw) return;
      lastDashDraw = key;

      dashCtx.fillStyle = '#060b14';
      dashCtx.fillRect(0, 0, 256, 128);
      dashCtx.strokeStyle = isBoosting ? '#38bdf8' : '#1e3a8a';
      dashCtx.lineWidth = 4;
      dashCtx.strokeRect(4, 4, 248, 120);

      dashCtx.fillStyle = '#f8fafc';
      dashCtx.font = 'bold 54px monospace';
      dashCtx.textAlign = 'center';
      dashCtx.fillText(String(roundedSpeed).padStart(3, '0'), 112, 74);

      dashCtx.fillStyle = '#94a3b8';
      dashCtx.font = 'bold 16px sans-serif';
      dashCtx.fillText('KM/H', 112, 96);

      dashCtx.fillStyle = isBoosting ? '#38bdf8' : '#facc15';
      dashCtx.font = 'bold 42px monospace';
      dashCtx.fillText(`G${gear}`, 206, 68);

      dashCtx.fillStyle = '#1e293b';
      dashCtx.fillRect(20, 104, 216, 10);
      dashCtx.fillStyle = isBoosting ? '#38bdf8' : '#0ea5e9';
      dashCtx.fillRect(20, 104, (216 * Math.max(0, Math.min(100, nitro))) / 100, 10);

      dashTexture.needsUpdate = true;
    };
  }

  return {
    root,
    bodyGroup,
    wheelMeshes,
    frontWheelPivots,
    brakeDiscMats,
    taillightMat,
    nitroFlames,
    canopyMesh,
    cockpitGroup,
    steeringWheel,
    dashCanvas,
    dashCtx,
    dashTexture,
    updateCockpitDash,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
