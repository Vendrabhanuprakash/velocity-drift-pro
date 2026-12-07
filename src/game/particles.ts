import * as THREE from 'three';
import { ProceduralTextures } from './textures';

type ParticleKind = 'smoke' | 'dust' | 'spark';

interface ParticleSlot {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  sizeStart: number;
  sizeEnd: number;
}

const MAX_PUFFS = 260;
const MAX_SPARKS = 140;
const MAX_SKIDMARKS = 900;

export class EffectsSystem {
  public readonly group = new THREE.Group();

  private puffMesh: THREE.InstancedMesh;
  private puffSlots: ParticleSlot[] = [];
  private puffCursor = 0;

  private sparkMesh: THREE.InstancedMesh;
  private sparkSlots: ParticleSlot[] = [];
  private sparkCursor = 0;

  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidUsed = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly colorTmp = new THREE.Color();
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(textures: ProceduralTextures) {
    // 1. Pooled Billboards / Puffs for Tire Smoke & Off-track Dirt Dust
    const puffGeo = new THREE.PlaneGeometry(1, 1);
    const puffMat = new THREE.MeshBasicMaterial({
      map: textures.smokeParticleMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, MAX_PUFFS);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.puffSlots.push({
        active: false,
        kind: 'smoke',
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        sizeStart: 0.5,
        sizeEnd: 2.2,
      });
      this.puffMesh.setMatrixAt(i, zeroMat);
      this.puffMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.puffMesh.computeBoundingSphere();
    this.group.add(this.puffMesh);

    // 2. Pooled Crash Sparks
    const sparkGeo = new THREE.PlaneGeometry(0.45, 0.45);
    const sparkMat = new THREE.MeshBasicMaterial({
      map: textures.sparkParticleMap,
      color: 0xffd166,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkSlots.push({
        active: false,
        kind: 'spark',
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.5,
        sizeStart: 0.6,
        sizeEnd: 0.1,
      });
      this.sparkMesh.setMatrixAt(i, zeroMat);
    }
    this.sparkMesh.computeBoundingSphere();
    this.group.add(this.sparkMesh);

    // 3. Persistent Ring Buffer of Asphalt Skid Marks
    const skidGeo = new THREE.PlaneGeometry(0.32, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x090b10,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKIDMARKS);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < MAX_SKIDMARKS; i++) {
      this.skidMesh.setMatrixAt(i, zeroMat);
    }
    this.skidMesh.computeBoundingSphere();
    this.group.add(this.skidMesh);

    this.disposables.push(puffGeo, puffMat, sparkGeo, sparkMat, skidGeo, skidMat);
  }

  public spawnTireSmoke(x: number, y: number, z: number, vx: number, vz: number): void {
    const slot = this.puffSlots[this.puffCursor];
    this.puffCursor = (this.puffCursor + 1) % MAX_PUFFS;
    slot.active = true;
    slot.kind = 'smoke';
    slot.x = x + (Math.random() - 0.5) * 0.25;
    slot.y = y + 0.18;
    slot.z = z + (Math.random() - 0.5) * 0.25;
    slot.vx = vx * 0.15 + (Math.random() - 0.5) * 1.4;
    slot.vy = 1.2 + Math.random() * 0.9;
    slot.vz = vz * 0.15 + (Math.random() - 0.5) * 1.4;
    slot.age = 0;
    slot.maxAge = 0.55 + Math.random() * 0.25;
    slot.sizeStart = 0.55;
    slot.sizeEnd = 2.4;

    this.colorTmp.setHex(0xe2e8f0);
    this.puffMesh.setColorAt(
      (this.puffCursor - 1 + MAX_PUFFS) % MAX_PUFFS,
      this.colorTmp
    );
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;
  }

  public spawnDirtDust(x: number, y: number, z: number, vx: number, vz: number): void {
    const slot = this.puffSlots[this.puffCursor];
    this.puffCursor = (this.puffCursor + 1) % MAX_PUFFS;
    slot.active = true;
    slot.kind = 'dust';
    slot.x = x + (Math.random() - 0.5) * 0.35;
    slot.y = y + 0.22;
    slot.z = z + (Math.random() - 0.5) * 0.35;
    slot.vx = vx * 0.2 + (Math.random() - 0.5) * 2.2;
    slot.vy = 1.6 + Math.random() * 1.3;
    slot.vz = vz * 0.2 + (Math.random() - 0.5) * 2.2;
    slot.age = 0;
    slot.maxAge = 0.6 + Math.random() * 0.3;
    slot.sizeStart = 0.65;
    slot.sizeEnd = 2.7;

    this.colorTmp.setHex(0x8b6b46);
    this.puffMesh.setColorAt(
      (this.puffCursor - 1 + MAX_PUFFS) % MAX_PUFFS,
      this.colorTmp
    );
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;
  }

  public spawnCrashSparks(x: number, y: number, z: number, count = 28): void {
    for (let i = 0; i < count; i++) {
      const slot = this.sparkSlots[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      slot.active = true;
      slot.kind = 'spark';
      slot.x = x + (Math.random() - 0.5) * 0.6;
      slot.y = y + 0.55 + Math.random() * 0.4;
      slot.z = z + (Math.random() - 0.5) * 0.6;
      const angle = Math.random() * Math.PI * 2;
      const speed = 6 + Math.random() * 14;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = 3.5 + Math.random() * 7.5;
      slot.vz = Math.sin(angle) * speed;
      slot.age = 0;
      slot.maxAge = 0.35 + Math.random() * 0.3;
      slot.sizeStart = 0.9 + Math.random() * 0.6;
      slot.sizeEnd = 0.08;
    }
  }

  public addSkidMark(x: number, y: number, z: number, yawAngle: number): void {
    const idx = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % MAX_SKIDMARKS;
    if (this.skidUsed < MAX_SKIDMARKS) this.skidUsed++;

    this.dummy.position.set(x, y + 0.035, z);
    this.dummy.rotation.set(0, yawAngle, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.skidMesh.setMatrixAt(idx, this.dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public clearSkidMarks(): void {
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_SKIDMARKS; i++) {
      this.skidMesh.setMatrixAt(i, zeroMat);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = 0;
    this.skidUsed = 0;
  }

  public update(dt: number, camera: THREE.Camera): void {
    let puffDirty = false;
    for (let i = 0; i < MAX_PUFFS; i++) {
      const s = this.puffSlots[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.puffMesh.setMatrixAt(i, this.dummy.matrix);
        puffDirty = true;
        continue;
      }
      const p = s.age / s.maxAge;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vy *= 0.96;

      const sz = THREE.MathUtils.lerp(s.sizeStart, s.sizeEnd, p) * (1 - p * 0.35);
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.quaternion.copy(camera.quaternion);
      this.dummy.scale.set(sz, sz, sz);
      this.dummy.updateMatrix();
      this.puffMesh.setMatrixAt(i, this.dummy.matrix);
      puffDirty = true;
    }
    if (puffDirty) this.puffMesh.instanceMatrix.needsUpdate = true;

    let sparkDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparkSlots[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        sparkDirty = true;
        continue;
      }
      const p = s.age / s.maxAge;
      s.vy -= 18 * dt; // gravity
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const sz = THREE.MathUtils.lerp(s.sizeStart, s.sizeEnd, p);
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.quaternion.copy(camera.quaternion);
      this.dummy.scale.set(sz, sz, sz);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      sparkDirty = true;
    }
    if (sparkDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
