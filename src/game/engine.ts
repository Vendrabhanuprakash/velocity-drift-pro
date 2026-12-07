import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  CameraMode,
  HudTelemetry,
  InputState,
  LevelId,
  MinimapRacerPoint,
  RacePhase,
  RacerConfig,
  ScreenTagProjection,
} from '../types/racing';
import { createProceduralTextures, ProceduralTextures } from './textures';
import { LEVELS } from './levels';
import { RacingTrack } from './track';
import { createSupercar, SupercarRig } from './supercar';
import { EffectsSystem } from './particles';
import { RacingAudioEngine } from './audio';

export const RACER_CONFIGS: RacerConfig[] = [
  {
    id: 'player',
    name: 'YOU',
    isPlayer: true,
    colorHex: '#0b5cff',
    accentHex: '#ffffff',
    hasRacingStripes: true,
    topSpeedKmh: 298,
    accelMultiplier: 1.0,
    laneBias: 0,
  },
  {
    id: 'ai-red',
    name: 'V. Rossi',
    isPlayer: false,
    colorHex: '#dc2626',
    accentHex: '#fecaca',
    hasRacingStripes: false,
    topSpeedKmh: 292,
    accelMultiplier: 0.99,
    laneBias: -2.4,
  },
  {
    id: 'ai-yellow',
    name: 'K. Sato',
    isPlayer: false,
    colorHex: '#eab308',
    accentHex: '#fef08a',
    hasRacingStripes: false,
    topSpeedKmh: 288,
    accelMultiplier: 0.97,
    laneBias: 2.6,
  },
  {
    id: 'ai-green',
    name: 'L. Vance',
    isPlayer: false,
    colorHex: '#10b981',
    accentHex: '#a7f3d0',
    hasRacingStripes: false,
    topSpeedKmh: 284,
    accelMultiplier: 0.95,
    laneBias: -3.2,
  },
  {
    id: 'ai-black',
    name: 'M. Kurosawa',
    isPlayer: false,
    colorHex: '#18181b',
    accentHex: '#94a3b8',
    hasRacingStripes: false,
    topSpeedKmh: 295,
    accelMultiplier: 1.01,
    laneBias: 1.5,
  },
  {
    id: 'ai-orange',
    name: 'A. Moreau',
    isPlayer: false,
    colorHex: '#f97316',
    accentHex: '#fed7aa',
    hasRacingStripes: false,
    topSpeedKmh: 281,
    accelMultiplier: 0.94,
    laneBias: 3.4,
  },
];

interface RacerState {
  config: RacerConfig;
  rig: SupercarRig;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number; // m/s
  steerAngle: number;
  steerHoldTime: number;
  driftAngle: number;
  isDrifting: boolean;
  driftScore: number;
  nitro: number; // 0..100
  isBoosting: boolean;
  isOffTrack: boolean;
  respawnTimer: number;
  invulnTimer: number;
  wheelSpin: number;
  sampleIdx: number;
  lapProgress: number; // 0..1
  passedMidpoint: boolean;
  lap: number; // 1..totalLaps
  totalProgress: number; // lap + lapProgress
  rank: number;
  lapStartTimeMs: number;
  bestLapMs: number | null;
  finishTimeMs: number | null;
  pitchTilt: number;
  rollTilt: number;
  skidAccum: number;
  dustAccum: number;
  aiOverTakeOffset: number;
  aiNitroCooldown: number;
}

const TOTAL_LAPS = 3;

// Pre-allocated scratch math helpers (zero GC in render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class RacingEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private sunTarget: THREE.Object3D;
  private textures: ProceduralTextures;
  private track: RacingTrack;
  private effects: EffectsSystem;
  public readonly audio = new RacingAudioEngine();

  private readonly isSoftwareGl: boolean;
  private currentLevelId: LevelId = 1;
  private racers: RacerState[] = [];
  private phase: RacePhase = 'menu';
  private phaseBeforeSystemPause: RacePhase | null = null;
  private systemPaused = false;
  private firstFrameNotified = false;
  private cameraMode: CameraMode = 'chase';
  private audioMuted = false;

  private countdownTimer = 3.0;
  private lastCountdownBeep = 4;
  private raceElapsedMs = 0;

  private input: InputState = {
    accelerate: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    nitro: false,
  };

  private cameraPos = new THREE.Vector3();
  private cameraLookAt = new THREE.Vector3();
  private cameraShake = 0;
  private menuOrbitAngle = 0;
  private currentFov = 64;

  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private hudThrottleAccum = 0;

  private onTelemetryUpdate: (telemetry: HudTelemetry) => void;
  private onMinimapUpdate: (points: MinimapRacerPoint[]) => void;
  private onTagsUpdate: (tags: ScreenTagProjection[]) => void;
  private onFirstFrame?: () => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onTelemetry: (t: HudTelemetry) => void;
      onMinimap: (pts: MinimapRacerPoint[]) => void;
      onTags: (tags: ScreenTagProjection[]) => void;
      onFirstFrame?: () => void;
      initialMuted?: boolean;
    }
  ) {
    this.container = container;
    this.onTelemetryUpdate = callbacks.onTelemetry;
    this.onMinimapUpdate = callbacks.onMinimap;
    this.onTagsUpdate = callbacks.onTags;
    this.onFirstFrame = callbacks.onFirstFrame;
    if (callbacks.initialMuted !== undefined) {
      this.audioMuted = callbacks.initialMuted;
      this.audio.setMuted(this.audioMuted);
    }

    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const initialLvl = LEVELS[this.currentLevelId].config;
    this.scene.background = new THREE.Color(initialLvl.skyHex);
    this.scene.fog = new THREE.FogExp2(initialLvl.fogHex, initialLvl.fogDensity);
    this.scene.environmentIntensity = 0.62;

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.15, 1800);

    // Studio & Daylight PBR Environment Reflections (on all devices)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Balanced Daylight / Sunset Sun + Cool Sky Hemisphere Fill
    this.hemiLight = new THREE.HemisphereLight(
      initialLvl.hemiSkyHex,
      initialLvl.hemiGroundHex,
      initialLvl.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initialLvl.sunColorHex, initialLvl.sunIntensity);
    this.sunLight.position.set(60, 85, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    const d = 55;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;

    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sunTarget);
    this.sunLight.target = this.sunTarget;
    this.scene.add(this.sunLight);

    // Subtle rim backlight for car metallic contrast
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.35);
    rimLight.position.set(-70, 40, -90);
    this.scene.add(rimLight);

    // Procedural Textures, Circuit Track, Effects & 6 Sculpted Supercars
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.track = new RacingTrack(this.currentLevelId, this.textures);
    this.scene.add(this.track.group);

    this.effects = new EffectsSystem(this.textures);
    this.scene.add(this.effects.group);

    for (const cfg of RACER_CONFIGS) {
      const rig = createSupercar(cfg, this.textures, this.isSoftwareGl);
      this.scene.add(rig.root);
      this.racers.push(this.createInitialRacerState(cfg, rig));
    }

    this.resetGridPositions();

    // Post-Processing: EffectComposer + calibrated UnrealBloomPass + OutputPass on real GPUs
    if (!this.isSoftwareGl) {
      const composer = new EffectComposer(this.renderer);
      composer.setSize(width, height);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      composer.addPass(new RenderPass(this.scene, this.camera));

      // Only emissive taillights, chevron signs, and nitro flames exceed threshold 0.92
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.35, // strength
        0.2,  // radius
        0.92  // threshold
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloomPass;

      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.emitHudSnapshot();
    this.lastTimestamp = performance.now();
    this.tick(this.lastTimestamp);
  }

  private createInitialRacerState(config: RacerConfig, rig: SupercarRig): RacerState {
    return {
      config,
      rig,
      x: 0,
      y: 0,
      z: 0,
      heading: Math.PI,
      speed: 0,
      steerAngle: 0,
      steerHoldTime: 0,
      driftAngle: 0,
      isDrifting: false,
      driftScore: 0,
      nitro: 65,
      isBoosting: false,
      isOffTrack: false,
      respawnTimer: 0,
      invulnTimer: 0,
      wheelSpin: 0,
      sampleIdx: 0,
      lapProgress: 0,
      passedMidpoint: false,
      lap: 1,
      totalProgress: 1,
      rank: 1,
      lapStartTimeMs: 0,
      bestLapMs: null,
      finishTimeMs: null,
      pitchTilt: 0,
      rollTilt: 0,
      skidAccum: 0,
      dustAccum: 0,
      aiOverTakeOffset: 0,
      aiNitroCooldown: 2 + Math.random() * 4,
    };
  }

  public getTrackOutline(): {
    points: Array<{ x: number; z: number }>;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    finishLine: { x: number; z: number; heading: number };
  } {
    const sf = this.track.getSampleByIndex(this.track.startFinishSampleIdx);
    return {
      points: this.track.minimapPoints,
      bounds: this.track.bounds,
      finishLine: { x: sf.point.x, z: sf.point.z, heading: sf.heading },
    };
  }

  public resetGridPositions(): void {
    const totalSamples = this.track.samples.length;
    const sfIdx = this.track.startFinishSampleIdx;

    // Place 5 AI racers ahead of Player (P6) on a 2-column staggered starting grid
    const gridOrder = [
      this.racers[1], // P1 Red
      this.racers[4], // P2 Black
      this.racers[2], // P3 Yellow
      this.racers[3], // P4 Green
      this.racers[5], // P5 Orange
      this.racers[0], // P6 Player (Blue)
    ];

    gridOrder.forEach((r, slot) => {
      const backSamples = 4 + Math.floor(slot / 2) * 5;
      const sIdx = (sfIdx - backSamples + totalSamples) % totalSamples;
      const sample = this.track.getSampleByIndex(sIdx);
      const lat = slot % 2 === 0 ? -2.8 : 2.8;

      r.sampleIdx = sIdx;
      r.x = sample.point.x + sample.right.x * lat;
      r.z = sample.point.z + sample.right.z * lat;
      r.y = sample.point.y;
      r.heading = sample.heading;
      r.speed = 0;
      r.steerAngle = 0;
      r.steerHoldTime = 0;
      r.driftAngle = 0;
      r.isDrifting = false;
      r.driftScore = 0;
      r.nitro = 75;
      r.isBoosting = false;
      r.isOffTrack = false;
      r.respawnTimer = 0;
      r.invulnTimer = 0;
      r.lap = 1;
      r.lapProgress = -(backSamples / totalSamples);
      r.passedMidpoint = false;
      r.totalProgress = 1 + r.lapProgress;
      r.rank = slot + 1;
      r.lapStartTimeMs = 0;
      r.bestLapMs = null;
      r.finishTimeMs = null;
      r.pitchTilt = 0;
      r.rollTilt = 0;
      r.rig.root.visible = true;
      this.syncCarTransform(r, 0);
    });

    this.effects.clearSkidMarks();
    this.raceElapsedMs = 0;
    this.countdownTimer = 3.0;
    this.lastCountdownBeep = 4;

    const player = this.racers[0];
    const backX = Math.sin(player.heading);
    const backZ = Math.cos(player.heading);
    this.cameraPos.set(player.x - backX * 7.8, player.y + 3.1, player.z - backZ * 7.8);
    this.cameraLookAt.set(player.x + backX * 8, player.y + 1.2, player.z + backZ * 8);
  }

  public setLevel(levelId: LevelId): void {
    if (this.currentLevelId === levelId && this.track) {
      this.resetGridPositions();
      this.emitHudSnapshot();
      return;
    }
    this.currentLevelId = levelId;
    const lvl = LEVELS[levelId].config;

    this.scene.remove(this.track.group);
    this.track.dispose();
    this.track = new RacingTrack(levelId, this.textures);
    this.scene.add(this.track.group);

    this.scene.background = new THREE.Color(lvl.skyHex);
    this.scene.fog = new THREE.FogExp2(lvl.fogHex, lvl.fogDensity);
    this.hemiLight.color.setHex(lvl.hemiSkyHex);
    this.hemiLight.groundColor.setHex(lvl.hemiGroundHex);
    this.hemiLight.intensity = lvl.hemiIntensity;
    this.sunLight.color.setHex(lvl.sunColorHex);
    this.sunLight.intensity = lvl.sunIntensity;

    this.resetGridPositions();
    this.emitHudSnapshot();
    this.updateProjections();
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.phaseBeforeSystemPause = null;
    this.resetGridPositions();
    this.audio.updateTelemetry(0, 0, false, false, false, false);
    this.emitHudSnapshot();
  }

  public startRace(levelId?: LevelId): void {
    this.audio.unlock();
    this.phaseBeforeSystemPause = null;
    if (levelId !== undefined && levelId !== this.currentLevelId) {
      this.setLevel(levelId);
    } else {
      this.resetGridPositions();
    }
    this.phase = 'countdown';
    this.countdownTimer = 3.0;
    this.lastCountdownBeep = 4;
    this.emitHudSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'racing') {
      this.phase = 'paused';
      this.audio.updateTelemetry(0, 0, false, false, false, false);
      this.emitHudSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = 'racing';
      this.lastTimestamp = performance.now();
      this.emitHudSnapshot();
    }
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : 'chase';
    const player = this.racers[0];
    if (player.rig.cockpitGroup) {
      player.rig.cockpitGroup.visible = this.cameraMode === 'cockpit';
      player.rig.canopyMesh.visible = this.cameraMode !== 'cockpit';
    }
    this.emitHudSnapshot();
  }

  public toggleAudioMute(): void {
    this.audio.unlock();
    this.audioMuted = !this.audioMuted;
    this.audio.setMuted(this.audioMuted);
    this.emitHudSnapshot();
  }

  public setSystemMuted(muted: boolean): void {
    this.audioMuted = muted;
    this.audio.setMuted(muted);
    this.emitHudSnapshot();
  }

  public pauseFromSystem(): void {
    this.systemPaused = true;
    this.input = {
      accelerate: false,
      brake: false,
      steerLeft: false,
      steerRight: false,
      nitro: false,
    };
    this.audio.setMuted(true);
    this.audio.suspend();
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.phaseBeforeSystemPause = this.phase;
      this.phase = 'paused';
      this.emitHudSnapshot();
    }
  }

  public resumeFromSystem(): void {
    this.systemPaused = false;
    this.lastTimestamp = performance.now();
    this.audio.setMuted(this.audioMuted);
    this.audio.resume();
    if (this.phase === 'paused' && (this.phaseBeforeSystemPause === 'racing' || this.phaseBeforeSystemPause === 'countdown')) {
      this.phase = this.phaseBeforeSystemPause;
      this.phaseBeforeSystemPause = null;
      this.emitHudSnapshot();
    }
  }

  public setInput(partial: Partial<InputState>): void {
    Object.assign(this.input, partial);
    if (partial.accelerate || partial.nitro || partial.brake || partial.steerLeft || partial.steerRight) {
      this.audio.unlock();
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (now: number): void => {
    if (this.disposed) return;

    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (!this.systemPaused) {
      this.stepSimulation(dt);
    }

    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    if (!this.firstFrameNotified) {
      this.firstFrameNotified = true;
      this.onFirstFrame?.();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private stepSimulation(dt: number): void {
    const player = this.racers[0];

    if (this.phase === 'menu') {
      this.menuOrbitAngle += dt * 0.28;
      const radius = 9.5;
      const targetX = player.x + Math.sin(this.menuOrbitAngle) * radius;
      const targetZ = player.z + Math.cos(this.menuOrbitAngle) * radius;
      this.camera.position.set(targetX, player.y + 3.2, targetZ);
      this.camera.lookAt(player.x, player.y + 0.85, player.z);
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
      this.sunLight.position.set(player.x + 60, player.y + 85, player.z + 45);
      this.sunTarget.position.set(player.x, player.y, player.z);
      this.audio.updateTelemetry(0, 0, false, false, false, false);
      return;
    }

    if (this.phase === 'paused') {
      return;
    }

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const ceilVal = Math.max(0, Math.ceil(this.countdownTimer));
      if (ceilVal < this.lastCountdownBeep && ceilVal >= 1) {
        this.lastCountdownBeep = ceilVal;
        this.audio.playBeep(false);
        this.emitHudSnapshot();
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.audio.playBeep(true);
        this.emitHudSnapshot();
      }
      // Rev engine gently on starting grid if throttle pressed
      const rev = this.input.accelerate ? 0.65 : 0.15;
      this.audio.updateTelemetry(0, rev, false, false, false, true);
      this.updateCamera(dt);
      this.updateProjections();
      return;
    }

    if (this.phase === 'racing') {
      this.raceElapsedMs += dt * 1000;
    }

    // Update all 6 racers
    for (const r of this.racers) {
      if (r.config.isPlayer && this.phase === 'racing') {
        this.stepPlayerPhysics(r, dt);
      } else {
        this.stepAiPhysics(r, dt);
      }
      this.syncCarTransform(r, dt);
    }

    // Elastic car-to-car collision separation
    this.resolveCarCollisions();

    // Update standings & rankings
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finishTimeMs !== null && b.finishTimeMs !== null) {
        return a.finishTimeMs - b.finishTimeMs;
      }
      if (a.finishTimeMs !== null) return -1;
      if (b.finishTimeMs !== null) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    // Update particle effects & camera
    this.effects.update(dt, this.camera);
    this.updateCamera(dt);
    this.updateProjections();

    // Move sun shadow frustum with player
    this.sunLight.position.set(player.x + 60, player.y + 85, player.z + 45);
    this.sunTarget.position.set(player.x, player.y, player.z);

    // Update Web Audio telemetry
    const maxKmh = player.config.topSpeedKmh;
    const speedKmh = player.speed * 3.6;
    const speedRatio = Math.min(1, speedKmh / maxKmh);
    const { rpmRatio } = this.computeGearAndRpm(speedKmh, player.isBoosting);
    this.audio.updateTelemetry(
      speedRatio,
      rpmRatio,
      player.isDrifting,
      player.isBoosting,
      player.isOffTrack,
      this.phase === 'racing'
    );

    // Throttle React HUD state updates (~25 Hz) to keep render loop silky
    this.hudThrottleAccum += dt;
    if (this.hudThrottleAccum >= 0.04) {
      this.hudThrottleAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private stepPlayerPhysics(r: RacerState, dt: number): void {
    // Handle Respawn countdown (1 second after guardrail hit or far off-track)
    if (r.respawnTimer > 0) {
      r.respawnTimer -= dt;
      r.speed = THREE.MathUtils.damp(r.speed, 0, 5, dt);
      r.isDrifting = false;
      r.isBoosting = false;
      r.x += Math.sin(r.heading) * r.speed * dt;
      r.z += Math.cos(r.heading) * r.speed * dt;
      r.rig.root.visible = Math.floor(r.respawnTimer * 14) % 2 === 0;

      if (r.respawnTimer <= 0) {
        const safeSample = this.track.getSampleByIndex(r.sampleIdx);
        r.x = safeSample.point.x;
        r.z = safeSample.point.z;
        r.y = safeSample.point.y;
        r.heading = safeSample.heading;
        r.speed = 22; // rolling recovery onto track center
        r.driftAngle = 0;
        r.isOffTrack = false;
        r.invulnTimer = 1.2;
        r.rig.root.visible = true;
      }
      return;
    }

    if (r.invulnTimer > 0) {
      r.invulnTimer -= dt;
      r.rig.root.visible = Math.floor(r.invulnTimer * 12) % 2 === 0 || r.invulnTimer < 0.2;
    } else {
      r.rig.root.visible = true;
    }

    // 1. Query closest track point purely for surface detection & lap progress (NEVER locks horizontal position!)
    const trackInfo = this.track.getTrackInfoAt(r.x, r.z, r.sampleIdx);
    this.updateLapProgress(r, trackInfo.sampleIdx);

    r.isOffTrack = trackInfo.dist > this.track.roadHalfWidth;

    // 2. Check Guardrail collision or strayed too far off-track -> spark impact & 1s respawn
    if (
      r.invulnTimer <= 0 &&
      (trackInfo.dist >= this.track.guardrailOffset - 1.15 || trackInfo.dist > this.track.respawnDistance)
    ) {
      this.effects.spawnCrashSparks(r.x, r.y, r.z, 34);
      this.audio.playImpact();
      this.cameraShake = 0.85;
      r.speed *= 0.25;
      r.respawnTimer = 1.0;
      return;
    }

    // 3. True World-Space Steering & Powerslide Drifting
    const rawSteer = (this.input.steerLeft ? 1 : 0) + (this.input.steerRight ? -1 : 0);
    r.steerAngle = THREE.MathUtils.damp(r.steerAngle, rawSteer, 11, dt);

    if (Math.abs(rawSteer) > 0.1) {
      r.steerHoldTime += dt;
    } else {
      r.steerHoldTime = 0;
    }

    const baseTopSpeed = (r.config.topSpeedKmh / 3.6) * r.config.accelMultiplier;
    const canBoost = this.input.nitro && r.nitro > 1.5 && !r.isOffTrack;
    r.isBoosting = canBoost;

    if (canBoost) {
      r.nitro = Math.max(0, r.nitro - 28 * dt);
    }

    // Off-track reduces top speed by 45%
    let effectiveTopSpeed = baseTopSpeed * (r.isBoosting ? 1.28 : 1.0);
    if (r.isOffTrack) {
      effectiveTopSpeed = baseTopSpeed * 0.55;
    }

    // Acceleration / Braking
    if (r.isBoosting) {
      r.speed += 44 * dt;
    } else if (this.input.accelerate) {
      const accelCurve = 32 * (1 - 0.52 * Math.min(1, r.speed / baseTopSpeed));
      r.speed += Math.max(8, accelCurve) * dt;
    } else if (this.input.brake) {
      if (r.speed > 2) {
        r.speed -= 48 * dt;
      } else {
        r.speed = Math.max(-14, r.speed - 18 * dt);
      }
    } else {
      // Natural aerodynamic & rolling drag
      r.speed = THREE.MathUtils.damp(r.speed, 0, r.isOffTrack ? 1.8 : 0.45, dt);
    }

    // Extra off-track rolling resistance if exceeding 55% top speed
    if (r.isOffTrack && r.speed > effectiveTopSpeed) {
      r.speed = THREE.MathUtils.damp(r.speed, effectiveTopSpeed, 3.6, dt);
    }
    r.speed = THREE.MathUtils.clamp(r.speed, -14, effectiveTopSpeed);

    // Powerslide / Drift trigger: steering hard into a corner OR tapping brake while turning
    const speedKmh = r.speed * 3.6;
    const wantsDrift =
      !r.isOffTrack &&
      speedKmh > 85 &&
      Math.abs(rawSteer) > 0.25 &&
      (this.input.brake || r.steerHoldTime > 0.34);

    r.isDrifting = wantsDrift;

    if (r.isDrifting) {
      const targetSlip = Math.sign(rawSteer) * 0.36;
      r.driftAngle = THREE.MathUtils.damp(r.driftAngle, targetSlip, 6.5, dt);
      r.nitro = Math.min(100, r.nitro + 21 * dt);
      r.driftScore += Math.round(speedKmh * 0.85 * dt);
    } else {
      r.driftAngle = THREE.MathUtils.damp(r.driftAngle, 0, 8.5, dt);
    }

    // World-space heading rotation (ZERO auto-follow on track curves!)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(r.speed) / 22, 0.15, 1.0);
    const highSpeedTighten = 1.0 - 0.22 * THREE.MathUtils.clamp(r.speed / 85, 0, 1);
    const driftTurnMult = r.isDrifting ? 1.34 : 1.0;
    const offTrackGrip = r.isOffTrack ? 0.72 : 1.0;
    const reverseSign = r.speed >= -0.5 ? 1 : -1;

    const turnRate = 1.55 * speedFactor * highSpeedTighten * driftTurnMult * offTrackGrip * reverseSign;
    r.heading = normalizeAngle(r.heading + r.steerAngle * turnRate * dt);

    // Beginner steering assist (Level 1 / 2): ONLY active while player is steering, gently smooths corner entry
    const assist = this.track.levelConfig.steeringAssist;
    if (assist > 0 && !r.isOffTrack && Math.abs(rawSteer) > 0.1 && r.speed > 12) {
      const headingErr = normalizeAngle(trackInfo.heading - r.heading);
      if (Math.sign(headingErr) === Math.sign(rawSteer)) {
        r.heading = normalizeAngle(r.heading + headingErr * assist * 1.4 * dt);
      }
    }

    // Advance car in pure world-space along its heading vector
    const vx = Math.sin(r.heading) * r.speed;
    const vz = Math.cos(r.heading) * r.speed;
    r.x += vx * dt;
    r.z += vz * dt;
    r.y = THREE.MathUtils.damp(r.y, trackInfo.surfaceY, 16, dt);

    // Chassis pitch & body roll feedback
    const targetPitch = this.input.brake && r.speed > 5 ? 0.045 : this.input.accelerate || r.isBoosting ? -0.025 : 0;
    const targetRoll = -r.steerAngle * Math.min(1, r.speed / 50) * (r.isDrifting ? 0.085 : 0.05);
    r.pitchTilt = THREE.MathUtils.damp(r.pitchTilt, targetPitch, 10, dt);
    r.rollTilt = THREE.MathUtils.damp(r.rollTilt, targetRoll, 9, dt);

    // Rear wheel particle emissions & asphalt skid marks
    this.emitWheelEffects(r, vx, vz, dt);
  }

  private stepAiPhysics(r: RacerState, dt: number): void {
    const N = this.track.samples.length;
    const trackInfo = this.track.getTrackInfoAt(r.x, r.z, r.sampleIdx);
    this.updateLapProgress(r, trackInfo.sampleIdx);

    // Recovery if an AI ever strays off-track
    if (trackInfo.dist > this.track.guardrailOffset - 1.5) {
      const s = this.track.getSampleByIndex(r.sampleIdx);
      r.x = THREE.MathUtils.damp(r.x, s.point.x, 4, dt);
      r.z = THREE.MathUtils.damp(r.z, s.point.z, 4, dt);
    }

    // Lookahead target on spline + lane bias + dynamic passing offset
    const lookSamples = Math.round(12 + (r.speed / 80) * 14);
    const targetSample = this.track.getSampleByIndex(trackInfo.sampleIdx + lookSamples);
    const apexSample = this.track.getSampleByIndex(trackInfo.sampleIdx + lookSamples + 10);

    // Subtle overtaking avoidance if another car is close ahead
    r.aiOverTakeOffset = THREE.MathUtils.damp(r.aiOverTakeOffset, 0, 2.0, dt);
    for (const other of this.racers) {
      if (other === r) continue;
      const dx = other.x - r.x;
      const dz = other.z - r.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 14 * 14) {
        const fwdDot = dx * Math.sin(r.heading) + dz * Math.cos(r.heading);
        if (fwdDot > 0) {
          const rightDot = dx * Math.cos(r.heading) - dz * Math.sin(r.heading);
          r.aiOverTakeOffset = rightDot > 0 ? -3.4 : 3.4;
          break;
        }
      }
    }

    const maxLane = this.track.roadHalfWidth - 3.0;
    const desiredLane = THREE.MathUtils.clamp(r.config.laneBias + r.aiOverTakeOffset, -maxLane, maxLane);
    const tx = targetSample.point.x + targetSample.right.x * desiredLane;
    const tz = targetSample.point.z + targetSample.right.z * desiredLane;

    const desiredHeading = Math.atan2(tx - r.x, tz - r.z);
    const headingErr = normalizeAngle(desiredHeading - r.heading);

    r.steerAngle = THREE.MathUtils.clamp(headingErr * 2.4, -1, 1);
    const turnRate = 2.05 * THREE.MathUtils.clamp(r.speed / 18, 0.25, 1.0);
    r.heading = normalizeAngle(r.heading + r.steerAngle * turnRate * dt);

    // Corner speed modulation based on upcoming curvature & level difficulty
    const upcomingCurv = Math.max(Math.abs(targetSample.curvature), Math.abs(apexSample.curvature));
    const maxBase =
      (r.config.topSpeedKmh / 3.6) * r.config.accelMultiplier * this.track.levelConfig.aiPaceMultiplier;
    const player = this.racers[0];
    const progressDiff = r.totalProgress - player.totalProgress;
    const paceMod = THREE.MathUtils.clamp(1.0 - progressDiff * 0.24, 0.88, 1.06);

    let targetSpeed = maxBase * paceMod;
    if (upcomingCurv > 0.022) {
      targetSpeed *= 0.44;
    } else if (upcomingCurv > 0.013) {
      targetSpeed *= 0.68;
    }

    r.aiNitroCooldown -= dt;
    if (upcomingCurv < 0.004 && r.aiNitroCooldown <= 0 && r.nitro > 35 && r.speed > 42) {
      r.isBoosting = true;
      r.nitro = Math.max(0, r.nitro - 25 * dt);
      targetSpeed *= 1.15;
      if (r.nitro < 8) r.aiNitroCooldown = 5.5;
    } else {
      r.isBoosting = false;
      r.nitro = Math.min(100, r.nitro + 6 * dt);
    }

    if (r.speed < targetSpeed) {
      r.speed += 27 * r.config.accelMultiplier * this.track.levelConfig.aiPaceMultiplier * dt;
    } else {
      r.speed = THREE.MathUtils.damp(r.speed, targetSpeed, 3.2, dt);
    }

    const vx = Math.sin(r.heading) * r.speed;
    const vz = Math.cos(r.heading) * r.speed;
    r.x += vx * dt;
    r.z += vz * dt;
    r.y = THREE.MathUtils.damp(r.y, trackInfo.surfaceY, 16, dt);

    r.isDrifting = upcomingCurv > 0.017 && r.speed > 26 && Math.abs(r.steerAngle) > 0.42;
    const targetSlip = r.isDrifting ? Math.sign(r.steerAngle) * 0.26 : 0;
    r.driftAngle = THREE.MathUtils.damp(r.driftAngle, targetSlip, 6, dt);
    r.rollTilt = THREE.MathUtils.damp(r.rollTilt, -r.steerAngle * 0.055, 8, dt);
    r.pitchTilt = THREE.MathUtils.damp(r.pitchTilt, r.speed < targetSpeed ? -0.02 : 0.025, 8, dt);

    r.isOffTrack = trackInfo.dist > this.track.roadHalfWidth;
    this.emitWheelEffects(r, vx, vz, dt);
    void N;
  }

  private emitWheelEffects(r: RacerState, vx: number, vz: number, dt: number): void {
    const bodyYaw = r.heading + r.driftAngle;
    const sinY = Math.sin(bodyYaw);
    const cosY = Math.cos(bodyYaw);
    // Rear wheels are at local (+0.89, -1.32) and (-0.89, -1.32)
    const rxL = r.x + cosY * 0.89 - sinY * 1.32;
    const rzL = r.z - sinY * 0.89 - cosY * 1.32;
    const rxR = r.x - cosY * 0.89 - sinY * 1.32;
    const rzR = r.z + sinY * 0.89 - cosY * 1.32;

    if (r.isOffTrack && r.speed > 6) {
      r.dustAccum += dt;
      if (r.dustAccum >= 0.045) {
        r.dustAccum = 0;
        this.effects.spawnDirtDust(rxL, r.y, rzL, vx, vz);
        this.effects.spawnDirtDust(rxR, r.y, rzR, vx, vz);
      }
    } else if (r.isDrifting && r.speed > 14) {
      r.skidAccum += dt;
      if (r.skidAccum >= 0.025) {
        r.skidAccum = 0;
        this.effects.addSkidMark(rxL, r.y, rzL, r.heading);
        this.effects.addSkidMark(rxR, r.y, rzR, r.heading);
        this.effects.spawnTireSmoke(rxL, r.y, rzL, vx, vz);
        this.effects.spawnTireSmoke(rxR, r.y, rzR, vx, vz);
      }
    }
  }

  private resolveCarCollisions(): void {
    const minDist = 2.45;
    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      if (a.respawnTimer > 0) continue;
      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (b.respawnTimer > 0) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.001 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const overlap = (minDist - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;

          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          // Subtle bump momentum exchange
          a.speed *= 0.96;
          b.speed *= 0.96;
          if (a.config.isPlayer || b.config.isPlayer) {
            this.cameraShake = Math.max(this.cameraShake, 0.28);
            this.effects.spawnCrashSparks((a.x + b.x) * 0.5, a.y + 0.3, (a.z + b.z) * 0.5, 8);
          }
        }
      }
    }
  }

  private updateLapProgress(r: RacerState, newSampleIdx: number): void {
    const N = this.track.samples.length;
    const sf = this.track.startFinishSampleIdx;
    const oldRel = (r.sampleIdx - sf + N) % N;
    const newRel = (newSampleIdx - sf + N) % N;

    if (newRel > N * 0.35 && newRel < N * 0.72) {
      r.passedMidpoint = true;
    }

    // Detect crossing start/finish line forward vs backward
    if (oldRel > N * 0.78 && newRel < N * 0.22) {
      if (r.passedMidpoint) {
        const lapMs = this.raceElapsedMs - r.lapStartTimeMs;
        if (lapMs > 5000 && (r.bestLapMs === null || lapMs < r.bestLapMs)) {
          r.bestLapMs = lapMs;
        }
        r.lapStartTimeMs = this.raceElapsedMs;
        r.passedMidpoint = false;
        r.lap++;
        if (r.lap > TOTAL_LAPS && r.finishTimeMs === null) {
          r.finishTimeMs = this.raceElapsedMs;
          if (r.config.isPlayer && this.phase === 'racing') {
            this.phase = 'finished';
            this.audio.playBeep(true);
            this.emitHudSnapshot();
          }
        }
      }
    }

    r.sampleIdx = newSampleIdx;
    r.lapProgress = newRel / N;
    if (!r.passedMidpoint && newRel > N * 0.75) {
      r.totalProgress = r.lap - (N - newRel) / N;
    } else {
      r.totalProgress = Math.min(TOTAL_LAPS + 1, r.lap + r.lapProgress);
    }
  }

  private syncCarTransform(r: RacerState, dt: number): void {
    const rig = r.rig;
    rig.root.position.set(r.x, r.y, r.z);
    rig.root.rotation.y = r.heading + r.driftAngle;

    // Off-track bumpy vertical suspension vibration
    let bumpY = 0;
    if (r.isOffTrack && r.speed > 4) {
      bumpY = Math.sin(performance.now() * 0.048 + r.x) * 0.055;
    }
    rig.bodyGroup.position.y = bumpY;
    rig.bodyGroup.rotation.x = r.pitchTilt;
    rig.bodyGroup.rotation.z = r.rollTilt;

    // Wheel spin & front steering
    r.wheelSpin += (r.speed / 0.36) * dt;
    for (const w of rig.wheelMeshes) {
      w.rotation.x = r.wheelSpin;
    }
    for (const fp of rig.frontWheelPivots) {
      fp.rotation.y = r.steerAngle * 0.42;
    }

    // Glowing taillights & brake discs (calibrated so only LEDs bloom)
    const isBraking = r.config.isPlayer ? this.input.brake : r.pitchTilt > 0.015;
    rig.taillightMat.emissiveIntensity = isBraking ? 5.5 : 3.4;
    const discGlow = isBraking ? 2.6 : 0;
    for (const dm of rig.brakeDiscMats) {
      dm.emissiveIntensity = discGlow;
    }

    // Animated quad exhaust nitro flames
    const flicker = 0.8 + Math.random() * 0.55;
    for (const flame of rig.nitroFlames) {
      flame.visible = r.isBoosting;
      if (r.isBoosting) {
        flame.scale.set(1, 1, flicker);
      }
    }

    // Cockpit interior steering wheel & live digital dash
    if (r.config.isPlayer && rig.steeringWheel && rig.updateCockpitDash) {
      rig.steeringWheel.rotation.z = -r.steerAngle * 0.72;
      const speedKmh = Math.max(0, r.speed * 3.6);
      const { gear } = this.computeGearAndRpm(speedKmh, r.isBoosting);
      rig.updateCockpitDash(speedKmh, gear, r.nitro, r.isBoosting);
    }
  }

  private updateCamera(dt: number): void {
    const player = this.racers[0];
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 7, dt);

    const speedRatio = THREE.MathUtils.clamp((player.speed * 3.6) / 300, 0, 1.25);
    const targetFov =
      this.cameraMode === 'cockpit'
        ? 70 + (player.isBoosting ? 12 : speedRatio * 5)
        : 62 + (player.isBoosting ? 16 : speedRatio * 10);
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 7, dt);
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // Off-track bumpy camera shake + crash impact shake
    const offTrackShake = player.isOffTrack && player.speed > 8 ? 0.08 * Math.min(1, player.speed / 35) : 0;
    const totalShake = this.cameraShake * 0.35 + offTrackShake;
    const shakeX = totalShake > 0 ? (Math.random() - 0.5) * totalShake : 0;
    const shakeY = totalShake > 0 ? (Math.random() - 0.5) * totalShake : 0;

    if (this.cameraMode === 'cockpit') {
      // First-Person Driver Cockpit View looking over the metallic blue hood + steering wheel
      const bodyYaw = player.heading + player.driftAngle;
      const sinY = Math.sin(bodyYaw);
      const cosY = Math.cos(bodyYaw);

      // Driver eye position inside cockpit (slightly behind dash & above seat)
      const eyeX = player.x + sinY * -0.18 + shakeX * 0.5;
      const eyeY = player.y + 1.04 + shakeY * 0.5 + player.rig.bodyGroup.position.y;
      const eyeZ = player.z + cosY * -0.18;

      const lookX = player.x + sinY * 22;
      const lookY = player.y + 0.96 - player.pitchTilt * 4;
      const lookZ = player.z + cosY * 22;

      this.camera.position.set(eyeX, eyeY, eyeZ);
      this.camera.lookAt(lookX, lookY, lookZ);
      return;
    }

    // Behind-the-Car Dynamic Chase Camera
    const camYaw = player.heading + player.driftAngle * 0.35;
    const sinC = Math.sin(camYaw);
    const cosC = Math.cos(camYaw);

    const chaseDist = 7.4 + speedRatio * 1.4 + (player.isBoosting ? 1.1 : 0);
    const chaseHeight = 2.85 + speedRatio * 0.35;

    _vec3A.set(player.x - sinC * chaseDist, player.y + chaseHeight, player.z - cosC * chaseDist);
    const trackUnderCam = this.track.getTrackInfoAt(_vec3A.x, _vec3A.z, player.sampleIdx);
    if (_vec3A.y < trackUnderCam.surfaceY + 1.4) {
      _vec3A.y = trackUnderCam.surfaceY + 1.4;
    }

    const posAlpha = 1 - Math.exp(-10 * dt);
    this.cameraPos.lerp(_vec3A, posAlpha);

    _vec3B.set(player.x + sinC * 9.5, player.y + 1.15, player.z + cosC * 9.5);
    const lookAlpha = 1 - Math.exp(-14 * dt);
    this.cameraLookAt.lerp(_vec3B, lookAlpha);

    this.camera.position.set(this.cameraPos.x + shakeX, this.cameraPos.y + shakeY, this.cameraPos.z);
    this.camera.lookAt(this.cameraLookAt);
  }

  private updateProjections(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const player = this.racers[0];

    // 1. Minimap Racer Positions
    const minimapPts: MinimapRacerPoint[] = this.racers.map((r) => ({
      id: r.config.id,
      name: r.config.name,
      x: r.x,
      z: r.z,
      heading: r.heading,
      colorHex: r.config.colorHex,
      isPlayer: r.config.isPlayer,
      rank: r.rank,
    }));
    this.onMinimapUpdate(minimapPts);

    // 2. 3D-to-2D Projected AI Competitor Floating Tags
    const tags: ScreenTagProjection[] = [];
    for (let i = 1; i < this.racers.length; i++) {
      const r = this.racers[i];
      const dx = r.x - player.x;
      const dz = r.z - player.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      _vec3C.set(r.x, r.y + 2.05, r.z);
      _vec3C.project(this.camera);

      const inFront = _vec3C.z >= -1 && _vec3C.z <= 1;
      const sx = (_vec3C.x * 0.5 + 0.5) * width;
      const sy = (-_vec3C.y * 0.5 + 0.5) * height;
      const visible =
        inFront &&
        dist < 145 &&
        sx > 40 &&
        sx < width - 40 &&
        sy > 30 &&
        sy < height - 30;

      tags.push({
        id: r.config.id,
        name: r.config.name,
        colorHex: r.config.colorHex,
        rank: r.rank,
        screenX: sx,
        screenY: sy,
        visible,
        distance: dist,
      });
    }
    this.onTagsUpdate(tags);
  }

  private computeGearAndRpm(speedKmh: number, isBoosting: boolean): { gear: number; rpmRatio: number } {
    const thresholds = [0, 52, 102, 152, 204, 256, 390];
    let gear = 1;
    for (let g = 1; g <= 6; g++) {
      if (speedKmh >= thresholds[g - 1]) gear = g;
    }
    const low = thresholds[gear - 1];
    const high = thresholds[gear];
    const rpmRatio = THREE.MathUtils.clamp((speedKmh - low) / Math.max(1, high - low), 0.18, isBoosting ? 0.99 : 0.95);
    return { gear, rpmRatio };
  }

  private getUpcomingSharpTurn(player: RacerState): 'left' | 'right' | null {
    const N = this.track.samples.length;
    let maxAbsCurv = 0;
    let dir: 'left' | 'right' | null = null;
    for (let step = 8; step <= 48; step += 4) {
      const s = this.track.samples[(player.sampleIdx + step) % N];
      if (Math.abs(s.curvature) > maxAbsCurv) {
        maxAbsCurv = Math.abs(s.curvature);
        dir = s.curvature >= 0 ? 'right' : 'left';
      }
    }
    return maxAbsCurv > 0.0155 && player.speed > 22 ? dir : null;
  }

  private emitHudSnapshot(): void {
    const player = this.racers[0];
    const speedKmh = Math.max(0, Math.round(player.speed * 3.6));
    const { gear, rpmRatio } = this.computeGearAndRpm(speedKmh, player.isBoosting);

    const standings = [...this.racers]
      .sort((a, b) => a.rank - b.rank)
      .map((r) => ({
        id: r.config.id,
        name: r.config.name,
        colorHex: r.config.colorHex,
        isPlayer: r.config.isPlayer,
        rank: r.rank,
        lap: Math.min(TOTAL_LAPS, r.lap),
        finishTimeMs: r.finishTimeMs,
      }));

    this.onTelemetryUpdate({
      levelId: this.currentLevelId,
      levelName: this.track.levelConfig.name,
      levelDifficulty: this.track.levelConfig.difficulty,
      trackLengthKm: Number((this.track.totalLength / 1000).toFixed(1)),
      speedKmh,
      gear,
      rpmRatio,
      nitro: player.nitro,
      isBoosting: player.isBoosting,
      isDrifting: player.isDrifting,
      driftScore: player.driftScore,
      isOffTrack: player.isOffTrack,
      isRespawning: player.respawnTimer > 0,
      respawnTimer: Math.max(0, player.respawnTimer),
      sharpTurnAlert: this.phase === 'racing' ? this.getUpcomingSharpTurn(player) : null,
      lap: Math.min(TOTAL_LAPS, Math.max(1, player.lap)),
      totalLaps: TOTAL_LAPS,
      position: player.rank,
      totalRacers: this.racers.length,
      lapTimeMs: Math.max(0, this.raceElapsedMs - player.lapStartTimeMs),
      bestLapMs: player.bestLapMs,
      totalTimeMs: this.raceElapsedMs,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      phase: this.phase,
      cameraMode: this.cameraMode,
      audioMuted: this.audioMuted,
      standings,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.track.dispose();
    this.effects.dispose();
    this.textures.dispose();
    for (const r of this.racers) {
      r.rig.dispose();
    }
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
