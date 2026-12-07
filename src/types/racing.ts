export type CameraMode = 'chase' | 'cockpit';

export type RacePhase = 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';

export type LevelId = 1 | 2 | 3;

export interface LevelConfig {
  id: LevelId;
  name: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  subtitle: string;
  description: string;
  roadHalfWidth: number;
  shoulderHalfWidth: number;
  guardrailOffset: number;
  respawnDistance: number;
  steeringAssist: number; // 0..1 gentle lane-stability assist for beginners
  aiPaceMultiplier: number;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  sunColorHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  theme: 'coastal' | 'canyon' | 'alpine';
}

export interface InputState {
  accelerate: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  nitro: boolean;
}

export interface RacerConfig {
  id: string;
  name: string;
  isPlayer: boolean;
  colorHex: string;
  accentHex: string;
  hasRacingStripes: boolean;
  topSpeedKmh: number;
  accelMultiplier: number;
  laneBias: number;
}

export interface MinimapRacerPoint {
  id: string;
  name: string;
  x: number;
  z: number;
  heading: number;
  colorHex: string;
  isPlayer: boolean;
  rank: number;
}

export interface ScreenTagProjection {
  id: string;
  name: string;
  colorHex: string;
  rank: number;
  screenX: number;
  screenY: number;
  visible: boolean;
  distance: number;
}

export interface HudTelemetry {
  levelId: LevelId;
  levelName: string;
  levelDifficulty: 'Easy' | 'Medium' | 'Hard';
  trackLengthKm: number;
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  nitro: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  driftScore: number;
  isOffTrack: boolean;
  isRespawning: boolean;
  respawnTimer: number;
  sharpTurnAlert: 'left' | 'right' | null;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  lapTimeMs: number;
  bestLapMs: number | null;
  totalTimeMs: number;
  countdownValue: number; // 3, 2, 1, 0 (GO)
  phase: RacePhase;
  cameraMode: CameraMode;
  audioMuted: boolean;
  standings: Array<{
    id: string;
    name: string;
    colorHex: string;
    isPlayer: boolean;
    rank: number;
    lap: number;
    finishTimeMs: number | null;
  }>;
}
