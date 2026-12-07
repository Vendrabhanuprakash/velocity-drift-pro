import * as THREE from 'three';
import { LevelConfig, LevelId } from '../types/racing';
import { LEVELS } from './levels';
import { ProceduralTextures } from './textures';

export interface TrackSample {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number; // signed: + right turn, - left turn
  heading: number; // atan2(tangent.x, tangent.z)
}

export interface TrackQueryResult {
  sampleIdx: number;
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  signedOffset: number;
  dist: number;
  surfaceY: number;
  curvature: number;
  heading: number;
}

export interface TrackCornerMarker {
  t: number;
  direction: 'left' | 'right';
  severity: number;
}

export class RacingTrack {
  public readonly levelConfig: LevelConfig;
  public readonly roadHalfWidth: number;
  public readonly shoulderHalfWidth: number;
  public readonly guardrailOffset: number;
  public readonly respawnDistance: number;

  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: TrackSample[] = [];
  public readonly totalLength: number;
  public readonly group = new THREE.Group();
  public readonly cornerMarkers: TrackCornerMarker[] = [];
  public readonly minimapPoints: Array<{ x: number; z: number }> = [];
  public readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  public readonly startFinishSampleIdx: number;

  private readonly sampleCount = 1200;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(levelId: LevelId, textures: ProceduralTextures) {
    const levelDef = LEVELS[levelId];
    this.levelConfig = levelDef.config;
    this.roadHalfWidth = this.levelConfig.roadHalfWidth;
    this.shoulderHalfWidth = this.levelConfig.shoulderHalfWidth;
    this.guardrailOffset = this.levelConfig.guardrailOffset;
    this.respawnDistance = this.levelConfig.respawnDistance;

    this.curve = new THREE.CatmullRomCurve3(levelDef.waypoints, true, 'centripetal', 0.45);
    this.totalLength = this.curve.getLength();

    const up = new THREE.Vector3(0, 1, 0);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / this.sampleCount;
      const point = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const flatTan = new THREE.Vector3(tangent.x, 0, tangent.z).normalize();
      const right = new THREE.Vector3().crossVectors(flatTan, up).normalize();
      const heading = Math.atan2(flatTan.x, flatTan.z);

      this.samples.push({
        t,
        point,
        tangent,
        right,
        curvature: 0,
        heading,
      });

      if (i % 6 === 0) {
        this.minimapPoints.push({ x: point.x, z: point.z });
      }
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.z < minZ) minZ = point.z;
      if (point.z > maxZ) maxZ = point.z;
    }

    this.bounds = { minX, maxX, minZ, maxZ };

    // Compute signed curvature
    const win = 8;
    const stepArc = (this.totalLength / this.sampleCount) * win * 2;
    for (let i = 0; i < this.sampleCount; i++) {
      const prev = this.samples[(i - win + this.sampleCount) % this.sampleCount];
      const next = this.samples[(i + win) % this.sampleCount];
      let dHeading = next.heading - prev.heading;
      while (dHeading > Math.PI) dHeading -= Math.PI * 2;
      while (dHeading < -Math.PI) dHeading += Math.PI * 2;
      const crossY = prev.tangent.z * next.tangent.x - prev.tangent.x * next.tangent.z;
      const sign = crossY >= 0 ? -1 : 1;
      this.samples[i].curvature = (sign * Math.abs(dHeading)) / Math.max(1, stepArc);
    }

    // Locate start/finish line sample (closest to (0, 0, 0))
    let bestStartIdx = 0;
    let bestStartDist = Infinity;
    for (let i = 0; i < this.sampleCount; i++) {
      const p = this.samples[i].point;
      const d = p.x * p.x + p.z * p.z;
      if (d < bestStartDist) {
        bestStartDist = d;
        bestStartIdx = i;
      }
    }
    this.startFinishSampleIdx = bestStartIdx;

    this.buildRoadSurface(textures);
    this.buildApexCurbs(textures);
    this.buildGuardrails();
    this.buildChevronTurnSigns(textures);
    this.buildStartFinishGantry(textures);
    this.buildTerrainAndWater(textures);
    this.buildScenicFoliageAndRocks();
  }

  public getSampleByIndex(idx: number): TrackSample {
    const wrapped = ((idx % this.sampleCount) + this.sampleCount) % this.sampleCount;
    return this.samples[wrapped];
  }

  public getTrackInfoAt(x: number, z: number, hintIdx?: number): TrackQueryResult {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIdx !== undefined && hintIdx >= 0) {
      const windowRadius = 48;
      for (let offset = -windowRadius; offset <= windowRadius; offset++) {
        const idx = (hintIdx + offset + this.sampleCount) % this.sampleCount;
        const p = this.samples[idx].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (bestDistSq > 42 * 42 || hintIdx === undefined) {
      bestDistSq = Infinity;
      for (let i = 0; i < this.sampleCount; i++) {
        const p = this.samples[i].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const s = this.samples[bestIdx];
    const dx = x - s.point.x;
    const dz = z - s.point.z;
    const signedOffset = dx * s.right.x + dz * s.right.z;
    const along = dx * s.tangent.x + dz * s.tangent.z;
    const dist = Math.abs(signedOffset);
    const surfaceY = s.point.y + along * s.tangent.y;

    return {
      sampleIdx: bestIdx,
      t: s.t,
      point: s.point,
      tangent: s.tangent,
      right: s.right,
      signedOffset,
      dist,
      surfaceY,
      curvature: s.curvature,
      heading: s.heading,
    };
  }

  private buildRoadSurface(textures: ProceduralTextures): void {
    const N = this.sampleCount;
    const roadPositions: number[] = [];
    const roadNormals: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];

    const shPositions: number[] = [];
    const shNormals: number[] = [];
    const shUvs: number[] = [];
    const shIndices: number[] = [];

    const segLength = this.totalLength / N;
    let accumDist = 0;

    for (let i = 0; i <= N; i++) {
      const s = this.samples[i % N];
      const vCoord = accumDist / 18;
      accumDist += segLength;

      const lx = s.point.x - s.right.x * this.roadHalfWidth;
      const lz = s.point.z - s.right.z * this.roadHalfWidth;
      const rx = s.point.x + s.right.x * this.roadHalfWidth;
      const rz = s.point.z + s.right.z * this.roadHalfWidth;

      roadPositions.push(lx, s.point.y + 0.02, lz);
      roadPositions.push(rx, s.point.y + 0.02, rz);
      roadNormals.push(0, 1, 0, 0, 1, 0);
      roadUvs.push(0, vCoord, 1, vCoord);

      const slx = s.point.x - s.right.x * this.shoulderHalfWidth;
      const slz = s.point.z - s.right.z * this.shoulderHalfWidth;
      const srx = s.point.x + s.right.x * this.shoulderHalfWidth;
      const srz = s.point.z + s.right.z * this.shoulderHalfWidth;

      shPositions.push(slx, s.point.y - 0.03, slz);
      shPositions.push(srx, s.point.y - 0.03, srz);
      shNormals.push(0, 1, 0, 0, 1, 0);
      shUvs.push(0, vCoord * 1.5, 2, vCoord * 1.5);

      if (i < N) {
        const b = i * 2;
        roadIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        shIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    roadGeo.computeVertexNormals();

    const roadMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      roughnessMap: textures.asphaltRoughnessMap,
      roughness: 0.68,
      metalness: 0.08,
      envMapIntensity: 0.42,
    });

    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    const shGeo = new THREE.BufferGeometry();
    shGeo.setAttribute('position', new THREE.Float32BufferAttribute(shPositions, 3));
    shGeo.setAttribute('normal', new THREE.Float32BufferAttribute(shNormals, 3));
    shGeo.setAttribute('uv', new THREE.Float32BufferAttribute(shUvs, 2));
    shGeo.setIndex(shIndices);
    shGeo.computeVertexNormals();

    const shMat = new THREE.MeshStandardMaterial({
      map: textures.shoulderMap,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.3,
    });
    const shMesh = new THREE.Mesh(shGeo, shMat);
    shMesh.receiveShadow = true;
    this.group.add(shMesh);

    this.disposables.push(roadGeo, roadMat, shGeo, shMat);
  }

  private buildApexCurbs(textures: ProceduralTextures): void {
    const N = this.sampleCount;
    const curbThreshold = 0.0065;
    const curbWidth = 1.4;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    const addCurbRun = (startIdx: number, endIdx: number, sideSign: number) => {
      const len = endIdx - startIdx;
      if (len < 6) return;
      let vAcc = 0;
      for (let k = 0; k <= len; k++) {
        const s = this.samples[(startIdx + k) % N];
        const innerOff = sideSign * (this.roadHalfWidth - 0.15);
        const outerOff = sideSign * (this.roadHalfWidth + curbWidth);
        const ix = s.point.x + s.right.x * innerOff;
        const iz = s.point.z + s.right.z * innerOff;
        const ox = s.point.x + s.right.x * outerOff;
        const oz = s.point.z + s.right.z * outerOff;

        if (sideSign > 0) {
          positions.push(ix, s.point.y + 0.045, iz);
          positions.push(ox, s.point.y + 0.085, oz);
        } else {
          positions.push(ox, s.point.y + 0.085, oz);
          positions.push(ix, s.point.y + 0.045, iz);
        }
        normals.push(0, 1, 0, 0, 1, 0);
        uvs.push(0, vAcc, 1, vAcc);
        vAcc += 0.45;

        if (k < len) {
          const b = vertOffset + k * 2;
          indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      vertOffset += (len + 1) * 2;
    };

    let runStart = -1;
    let runSign = 0;
    for (let i = 0; i < N; i++) {
      const c = this.samples[i].curvature;
      const active = Math.abs(c) > curbThreshold;
      const sign = c >= 0 ? 1 : -1;
      if (active && runStart === -1) {
        runStart = i;
        runSign = sign;
      } else if ((!active || sign !== runSign) && runStart !== -1) {
        addCurbRun(Math.max(0, runStart - 4), Math.min(N - 1, i + 4), runSign);
        addCurbRun(Math.max(0, runStart - 2), Math.min(N - 1, i + 6), -runSign);
        runStart = active ? i : -1;
        runSign = sign;
      }
    }
    if (runStart !== -1) {
      addCurbRun(runStart, N - 1, runSign);
      addCurbRun(runStart, N - 1, -runSign);
    }

    if (positions.length > 0) {
      const curbGeo = new THREE.BufferGeometry();
      curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      curbGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      curbGeo.setIndex(indices);
      curbGeo.computeVertexNormals();

      const curbMat = new THREE.MeshStandardMaterial({
        map: textures.curbMap,
        roughness: 0.72,
        metalness: 0.04,
        envMapIntensity: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

      const curbMesh = new THREE.Mesh(curbGeo, curbMat);
      curbMesh.receiveShadow = true;
      this.group.add(curbMesh);
      this.disposables.push(curbGeo, curbMat);
    }
  }

  private buildGuardrails(): void {
    const N = this.sampleCount;
    const step = 4;
    const count = Math.floor(N / step);

    const railPositions: number[] = [];
    const railNormals: number[] = [];
    const railIndices: number[] = [];
    let vOff = 0;

    for (const side of [-1, 1]) {
      for (let k = 0; k <= count; k++) {
        const s = this.samples[(k * step) % N];
        const rx = s.point.x + s.right.x * (side * this.guardrailOffset);
        const rz = s.point.z + s.right.z * (side * this.guardrailOffset);
        const yBot = s.point.y + 0.35;
        const yTop = s.point.y + 0.92;

        railPositions.push(rx, yBot, rz);
        railPositions.push(rx, yTop, rz);
        const nx = -s.right.x * side;
        const nz = -s.right.z * side;
        railNormals.push(nx, 0, nz, nx, 0, nz);

        if (k < count) {
          const b = vOff + k * 2;
          if (side === 1) {
            railIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
          } else {
            railIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }
      }
      vOff += (count + 1) * 2;
    }

    const railGeo = new THREE.BufferGeometry();
    railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPositions, 3));
    railGeo.setAttribute('normal', new THREE.Float32BufferAttribute(railNormals, 3));
    railGeo.setIndex(railIndices);

    const railMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.72,
      roughness: 0.38,
      envMapIntensity: 0.65,
      side: THREE.DoubleSide,
    });
    const railMesh = new THREE.Mesh(railGeo, railMat);
    railMesh.castShadow = true;
    railMesh.receiveShadow = true;
    this.group.add(railMesh);

    const postGeo = new THREE.BoxGeometry(0.18, 1.05, 0.18);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.6,
      roughness: 0.45,
    });
    const postCount = count * 2;
    const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const side of [-1, 1]) {
      for (let k = 0; k < count; k++) {
        const s = this.samples[(k * step) % N];
        const px = s.point.x + s.right.x * (side * (this.guardrailOffset + 0.14));
        const pz = s.point.z + s.right.z * (side * (this.guardrailOffset + 0.14));
        dummy.position.set(px, s.point.y + 0.45, pz);
        dummy.rotation.set(0, s.heading, 0);
        dummy.updateMatrix();
        posts.setMatrixAt(idx++, dummy.matrix);
      }
    }
    posts.instanceMatrix.needsUpdate = true;
    posts.computeBoundingSphere();
    this.group.add(posts);

    this.disposables.push(railGeo, railMat, postGeo, postMat);
  }

  private buildChevronTurnSigns(textures: ProceduralTextures): void {
    const N = this.sampleCount;
    const sharpThreshold = this.levelConfig.id === 1 ? 0.0085 : 0.0135;
    let inCorner = false;
    let peakIdx = 0;
    let peakVal = 0;
    let cornerStart = 0;

    const signGeo = new THREE.PlaneGeometry(4.4, 2.2);
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.11, 2.6, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });

    const signMatRight = new THREE.MeshStandardMaterial({
      map: textures.chevronSignRightMap,
      emissiveMap: textures.chevronSignRightMap,
      emissive: new THREE.Color(0xfacc15),
      emissiveIntensity: 2.3,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });

    const signMatLeft = new THREE.MeshStandardMaterial({
      map: textures.chevronSignLeftMap,
      emissiveMap: textures.chevronSignLeftMap,
      emissive: new THREE.Color(0xfacc15),
      emissiveIntensity: 2.3,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });

    const placeSignBoard = (sampleIdx: number, dir: 'left' | 'right') => {
      const s = this.samples[(sampleIdx + N) % N];
      const outerSide = dir === 'right' ? -1 : 1;
      const ox = s.point.x + s.right.x * (outerSide * (this.guardrailOffset + 1.2));
      const oz = s.point.z + s.right.z * (outerSide * (this.guardrailOffset + 1.2));

      const signGroup = new THREE.Group();
      signGroup.position.set(ox, s.point.y, oz);
      signGroup.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);

      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 1.3;
      pole.castShadow = true;
      signGroup.add(pole);

      const board = new THREE.Mesh(signGeo, dir === 'right' ? signMatRight : signMatLeft);
      board.position.y = 2.65;
      signGroup.add(board);

      this.group.add(signGroup);
    };

    for (let i = 0; i < N; i++) {
      const c = this.samples[i].curvature;
      const absC = Math.abs(c);
      if (absC > sharpThreshold) {
        if (!inCorner) {
          inCorner = true;
          cornerStart = i;
          peakIdx = i;
          peakVal = absC;
        } else if (absC > peakVal) {
          peakVal = absC;
          peakIdx = i;
        }
      } else if (inCorner) {
        inCorner = false;
        const dir: 'left' | 'right' = this.samples[peakIdx].curvature >= 0 ? 'right' : 'left';
        this.cornerMarkers.push({
          t: this.samples[cornerStart].t,
          direction: dir,
          severity: peakVal,
        });

        placeSignBoard(cornerStart - 10, dir);
        placeSignBoard(Math.floor((cornerStart + peakIdx) * 0.5), dir);
        placeSignBoard(peakIdx + 6, dir);
      }
    }

    this.disposables.push(signGeo, poleGeo, poleMat, signMatRight, signMatLeft);
  }

  private buildStartFinishGantry(textures: ProceduralTextures): void {
    const s = this.samples[this.startFinishSampleIdx];
    const gantry = new THREE.Group();
    gantry.position.copy(s.point);
    gantry.rotation.y = s.heading;

    const stripGeo = new THREE.PlaneGeometry(this.roadHalfWidth * 2, 4.5);
    stripGeo.rotateX(-Math.PI / 2);
    const stripMat = new THREE.MeshStandardMaterial({
      map: textures.checkeredMap,
      roughness: 0.6,
      metalness: 0.08,
      envMapIntensity: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.y = 0.04;
    strip.receiveShadow = true;
    gantry.add(strip);

    const pillarGeo = new THREE.BoxGeometry(0.9, 8.2, 0.9);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-this.roadHalfWidth - 2.0, 4.1, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(this.roadHalfWidth + 2.0, 4.1, 0);
    rightPillar.castShadow = true;
    gantry.add(leftPillar, rightPillar);

    const beamGeo = new THREE.BoxGeometry((this.roadHalfWidth + 2.5) * 2, 1.8, 1.1);
    const beamMat = new THREE.MeshStandardMaterial({
      map: textures.checkeredMap,
      roughness: 0.5,
      metalness: 0.2,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 7.6, 0);
    beam.castShadow = true;
    gantry.add(beam);

    const lightGeo = new THREE.BoxGeometry(1.1, 0.32, 0.15);
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.6,
    });
    for (const lx of [-5.5, -2.0, 2.0, 5.5]) {
      const l1 = new THREE.Mesh(lightGeo, lightMat);
      l1.position.set(lx, 6.5, 0.6);
      const l2 = new THREE.Mesh(lightGeo, lightMat);
      l2.position.set(lx, 6.5, -0.6);
      gantry.add(l1, l2);
    }

    this.group.add(gantry);
    this.disposables.push(stripGeo, stripMat, pillarGeo, pillarMat, beamGeo, beamMat, lightGeo, lightMat);
  }

  private buildTerrainAndWater(textures: ProceduralTextures): void {
    const width = 980;
    const depth = 940;
    const centerX = (this.bounds.minX + this.bounds.maxX) * 0.5;
    const centerZ = (this.bounds.minZ + this.bounds.maxZ) * 0.5;
    const segX = 140;
    const segZ = 140;

    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate(centerX, 0, centerZ);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const coarseCount = 300;
    const coarsePts: THREE.Vector3[] = [];
    for (let i = 0; i < coarseCount; i++) {
      coarsePts.push(this.samples[i * 4].point);
    }

    const theme = this.levelConfig.theme;
    const colLow = new THREE.Color(
      theme === 'canyon' ? 0x8c5233 : theme === 'coastal' ? 0x355c30 : 0x2b4a27
    );
    const colDirt = new THREE.Color(theme === 'canyon' ? 0x704128 : 0x524231);
    const colHigh = new THREE.Color(
      theme === 'canyon' ? 0xb5683d : theme === 'coastal' ? 0x526478 : 0x475569
    );
    const colPeak = new THREE.Color(
      theme === 'canyon' ? 0xd48b5c : theme === 'coastal' ? 0x94a3b8 : 0xcbd5e1
    );
    const tmpCol = new THREE.Color();

    const clearRadius = this.guardrailOffset + 2.5;
    const blendRadius = clearRadius + 24;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);

      let minD2 = Infinity;
      let nearestY = 0;
      for (let j = 0; j < coarseCount; j++) {
        const p = coarsePts[j];
        const dx = vx - p.x;
        const dz = vz - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD2) {
          minD2 = d2;
          nearestY = p.y;
        }
      }
      const dist = Math.sqrt(minD2);

      const ridgeNoise =
        Math.sin(vx * 0.015) * Math.cos(vz * 0.014) * 14 +
        Math.sin(vx * 0.032 + vz * 0.024) * 6 +
        Math.cos(vx * 0.008 - vz * 0.011) * 18;

      const mountainBias =
        theme === 'coastal'
          ? Math.max(0, -vz * 0.045 + 4)
          : theme === 'canyon'
            ? Math.abs(Math.sin(vx * 0.012 + vz * 0.01)) * 22
            : Math.max(0, vx * 0.06 - vz * 0.08 + 8);

      const coastalDrop =
        theme === 'coastal' && vz > 160
          ? -10
          : vx < -80 && vz > 220
            ? -12
            : vz > 330
              ? -10
              : 0;

      const naturalY = Math.max(-8, ridgeNoise * 0.72 + mountainBias * 0.85 + coastalDrop);

      let finalY = naturalY;
      if (dist < clearRadius) {
        finalY = nearestY - 0.28;
      } else if (dist < blendRadius) {
        const blend = (dist - clearRadius) / (blendRadius - clearRadius);
        const smooth = blend * blend * (3 - 2 * blend);
        finalY = THREE.MathUtils.lerp(nearestY - 0.2, naturalY, smooth);
      }

      pos.setY(i, finalY);

      if (dist < clearRadius + 5) {
        tmpCol.copy(colDirt).lerp(colLow, (dist - clearRadius + 2) / 7);
      } else if (finalY > 26) {
        tmpCol.copy(colHigh).lerp(colPeak, Math.min(1, (finalY - 26) / 14));
      } else if (finalY > 12) {
        tmpCol.copy(colLow).lerp(colHigh, (finalY - 12) / 14);
      } else {
        tmpCol.copy(colLow);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: textures.grassDirtMap,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.3,
    });
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.receiveShadow = true;
    this.group.add(terrain);

    const waterGeo = new THREE.PlaneGeometry(2400, 2400);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: theme === 'canyon' ? 0x164e63 : 0x0b4f6c,
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.85,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(centerX, -4.5, centerZ);
    water.receiveShadow = true;
    this.group.add(water);

    this.disposables.push(geo, terrainMat, waterGeo, waterMat);
  }

  private buildScenicFoliageAndRocks(): void {
    const isCanyon = this.levelConfig.theme === 'canyon';
    const propCount = 240;

    const trunkGeo = isCanyon
      ? new THREE.DodecahedronGeometry(1.5, 0)
      : new THREE.CylinderGeometry(0.28, 0.42, 2.2, 6);
    if (!isCanyon) trunkGeo.translate(0, 1.1, 0);
    else trunkGeo.translate(0, 1.0, 0);

    const trunkMat = new THREE.MeshStandardMaterial({
      color: isCanyon ? 0x8c4a2e : 0x4a3525,
      roughness: 0.95,
    });

    const foliageGeo = isCanyon
      ? new THREE.DodecahedronGeometry(1.1, 0)
      : new THREE.ConeGeometry(2.1, 6.4, 7);
    if (!isCanyon) foliageGeo.translate(0, 4.8, 0);
    else foliageGeo.translate(0, 2.1, 0);

    const foliageMat = new THREE.MeshStandardMaterial({
      color: isCanyon ? 0xa35c38 : 0x1e4a28,
      roughness: 0.88,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, propCount);
    const crowns = new THREE.InstancedMesh(foliageGeo, foliageMat, propCount);
    trunks.castShadow = true;
    crowns.castShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let placed = 0;
    let seed = 1337 + this.levelConfig.id * 97;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    let attempts = 0;
    while (placed < propCount && attempts < 3000) {
      attempts++;
      const s = this.samples[Math.floor(rand() * this.sampleCount)];
      const side = rand() > 0.5 ? 1 : -1;
      const offset = this.guardrailOffset + 6.0 + rand() * 58;
      const tx = s.point.x + s.right.x * (side * offset);
      const tz = s.point.z + s.right.z * (side * offset);

      const info = this.getTrackInfoAt(tx, tz);
      if (info.dist < this.guardrailOffset + 5.0) continue;

      const scale = isCanyon ? 1.0 + rand() * 1.6 : 0.85 + rand() * 0.65;
      dummy.position.set(tx, info.surfaceY - 0.2, tz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(scale, scale * (0.9 + rand() * 0.35), scale);
      dummy.updateMatrix();

      trunks.setMatrixAt(placed, dummy.matrix);
      crowns.setMatrixAt(placed, dummy.matrix);
      if (isCanyon) {
        tint.setHSL(0.05 + (rand() - 0.5) * 0.03, 0.45, 0.32 + rand() * 0.14);
      } else {
        tint.setHSL(0.32 + (rand() - 0.5) * 0.05, 0.45, 0.2 + rand() * 0.1);
      }
      crowns.setColorAt(placed, tint);
      placed++;
    }

    trunks.count = placed;
    crowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    this.group.add(trunks, crowns);

    this.disposables.push(trunkGeo, trunkMat, foliageGeo, foliageMat);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
  }
}
