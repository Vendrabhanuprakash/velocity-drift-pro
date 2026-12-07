import React from 'react';
import {
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Coins,
  Flag,
  Lock,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Tv,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { HudTelemetry, InputState, LevelId } from '../types/racing';
import { LEVEL_LIST } from '../game/levels';
import { Minimap, MinimapHandle } from './Minimap';
import { inPlayables, PlayablesSaveData } from '../ytPlayables';

interface HudOverlayProps {
  telemetry: HudTelemetry;
  inputState: InputState;
  saveData: PlayablesSaveData;
  lastRaceCoins: number;
  lastRaceScore: number;
  rewardAdClaimed: boolean;
  rewardAdLoading: boolean;
  trackOutline: {
    points: Array<{ x: number; z: number }>;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    finishLine: { x: number; z: number; heading: number };
  } | null;
  minimapRef: React.RefObject<MinimapHandle | null>;
  onSelectLevel: (levelId: LevelId) => void;
  onUnlockLevelWithCoins: (levelId: LevelId) => void;
  onStartRace: () => void;
  onNextLevel: () => void;
  onReturnToMenu: () => void;
  onTogglePause: () => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onWatchRewardedAd: () => void;
  onInputChange: (partial: Partial<InputState>) => void;
}

export const LEVEL_UNLOCK_COST: Record<LevelId, number> = {
  1: 0,
  2: 150,
  3: 300,
};

function formatMs(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function ordinal(n: number): string {
  if (n === 1) return 'ST';
  if (n === 2) return 'ND';
  if (n === 3) return 'RD';
  return 'TH';
}

const DIFFICULTY_TEXT_COLOR: Record<'Easy' | 'Medium' | 'Hard', string> = {
  Easy: 'text-emerald-400',
  Medium: 'text-amber-400',
  Hard: 'text-rose-400',
};

export const HudOverlay: React.FC<HudOverlayProps> = ({
  telemetry,
  inputState,
  saveData,
  lastRaceCoins,
  lastRaceScore,
  rewardAdClaimed,
  rewardAdLoading,
  trackOutline,
  minimapRef,
  onSelectLevel,
  onUnlockLevelWithCoins,
  onStartRace,
  onNextLevel,
  onReturnToMenu,
  onTogglePause,
  onToggleCamera,
  onToggleMute,
  onWatchRewardedAd,
  onInputChange,
}) => {
  const isPlaying = telemetry.phase === 'racing' || telemetry.phase === 'countdown';

  const holdHandlers = (field: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onInputChange({ [field]: true });
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onInputChange({ [field]: false });
    },
    onPointerLeave: () => onInputChange({ [field]: false }),
    onPointerCancel: () => onInputChange({ [field]: false }),
  });

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Nitro Speed-Lines Overlay */}
      {telemetry.isBoosting && telemetry.phase === 'racing' && (
        <div className="pointer-events-none fixed inset-0 z-0 nitro-speed-lines opacity-90" />
      )}

      {/* Top Row: Left Race Standings/Lap/Timer & Right Circuit Minimap + Utility Buttons */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        {/* Top-Left: Position, Lap, & Lap Timers */}
        {telemetry.phase !== 'menu' ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-stretch gap-3">
              <div className="bg-slate-950/85 border border-white/15 rounded-xl px-4 py-2.5 shadow-lg flex items-baseline gap-1.5">
                <span className="font-display text-4xl font-bold italic text-sky-400 leading-none font-mono-hud">
                  {telemetry.position}
                </span>
                <span className="font-display text-sm font-bold text-slate-300">
                  {ordinal(telemetry.position)}
                </span>
                <span className="text-xs text-slate-400 font-mono-hud ml-1">
                  / {telemetry.totalRacers}
                </span>
              </div>

              <div className="bg-slate-950/85 border border-white/15 rounded-xl px-4 py-2.5 shadow-lg flex flex-col justify-center">
                <span className="text-[11px] font-medium text-slate-400">
                  {telemetry.levelName} · Lap
                </span>
                <span className="font-display text-2xl font-bold text-white leading-none font-mono-hud">
                  {telemetry.lap}
                  <span className="text-slate-400 text-base"> / {telemetry.totalLaps}</span>
                </span>
              </div>
            </div>

            <div className="bg-slate-950/80 border border-white/10 rounded-xl px-3.5 py-2 flex items-center gap-4 text-xs text-slate-300 font-mono-hud">
              <div>
                <span className="text-slate-400 mr-1.5">Time</span>
                <span className="text-white font-bold">{formatMs(telemetry.lapTimeMs)}</span>
              </div>
              {telemetry.bestLapMs !== null && (
                <div>
                  <span className="text-slate-400 mr-1.5">Best</span>
                  <span className="text-emerald-400 font-bold">{formatMs(telemetry.bestLapMs)}</span>
                </div>
              )}
              {telemetry.driftScore > 0 && (
                <div>
                  <span className="text-slate-400 mr-1.5">Drift</span>
                  <span className="text-amber-400 font-bold">{telemetry.driftScore}</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-slate-950/80 border border-white/15 rounded-xl px-4 py-2.5 shadow-lg">
            <h1 className="font-display text-xl font-bold tracking-wide text-white">
              Apex Horizon
            </h1>
            <p className="text-xs text-slate-300">
              Level {telemetry.levelId} · {telemetry.levelName}
            </p>
          </div>
        )}

        {/* Top-Right: Live Circuit Minimap + Camera [C], (Browser Audio), & Pause stacked neatly below */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <Minimap
            ref={minimapRef}
            trackOutline={trackOutline}
            trackLengthKm={telemetry.trackLengthKm}
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCamera}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Toggle Chase / Cockpit View (C)"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              <span>
                {telemetry.cameraMode === 'chase' ? 'Chase' : 'Cockpit'} [C]
              </span>
            </button>

            {!inPlayables && (
              <button
                type="button"
                onClick={onToggleMute}
                className="flex items-center justify-center p-2 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-white transition-colors cursor-pointer"
                aria-label={telemetry.audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                title={telemetry.audioMuted ? 'Unmute Audio' : 'Mute Audio'}
              >
                {telemetry.audioMuted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
              </button>
            )}

            {telemetry.phase !== 'menu' && telemetry.phase !== 'finished' && (
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center justify-center p-2 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-white transition-colors cursor-pointer"
                aria-label={telemetry.phase === 'paused' ? 'Resume Race' : 'Pause Race'}
                title="Pause / Resume (P)"
              >
                {telemetry.phase === 'paused' ? (
                  <Play className="w-4 h-4 text-amber-400" />
                ) : (
                  <Pause className="w-4 h-4 text-white" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Center Dynamic Alerts */}
      <div className="pointer-events-none fixed inset-x-0 top-24 z-10 flex flex-col items-center gap-2">
        {telemetry.phase === 'countdown' && (
          <div className="mt-10 bg-slate-950/90 border border-sky-400/50 rounded-2xl px-10 py-5 shadow-2xl text-center">
            <div className="text-xs font-medium tracking-widest text-sky-300 mb-1">
              Level {telemetry.levelId} · {telemetry.levelName}
            </div>
            <div className="font-display text-7xl font-bold italic text-white leading-none font-mono-hud">
              {telemetry.countdownValue > 0 ? telemetry.countdownValue : 'GO!'}
            </div>
          </div>
        )}

        {telemetry.phase === 'racing' && telemetry.isRespawning && (
          <div className="bg-rose-950/90 border border-rose-500/70 rounded-xl px-5 py-2.5 text-center shadow-xl">
            <div className="font-display text-lg font-bold text-rose-200">
              Crash Impact · Respawning onto Track ({telemetry.respawnTimer.toFixed(1)}s)
            </div>
          </div>
        )}

        {telemetry.phase === 'racing' && !telemetry.isRespawning && telemetry.isOffTrack && (
          <div className="bg-amber-950/90 border border-amber-500/70 rounded-xl px-4 py-1.5 text-xs font-semibold text-amber-200 shadow-lg">
            Off-Track Dirt · Speed Reduced -45%
          </div>
        )}

        {telemetry.phase === 'racing' &&
          !telemetry.isRespawning &&
          telemetry.sharpTurnAlert && (
            <div className="bg-slate-950/90 border border-amber-400/80 rounded-xl px-4 py-2 flex items-center gap-2 shadow-lg">
              {telemetry.sharpTurnAlert === 'left' ? (
                <ChevronLeft className="w-5 h-5 text-amber-400" />
              ) : null}
              <span className="font-display text-sm font-bold tracking-wider text-amber-300">
                {telemetry.sharpTurnAlert === 'left' ? 'Sharp Left Ahead' : 'Sharp Right Ahead'}
              </span>
              {telemetry.sharpTurnAlert === 'right' ? (
                <ChevronRight className="w-5 h-5 text-amber-400" />
              ) : null}
            </div>
          )}

        {telemetry.phase === 'racing' && telemetry.isDrifting && (
          <div className="bg-sky-950/85 border border-sky-400/60 rounded-xl px-4 py-1.5 text-xs font-bold tracking-wide text-sky-200 shadow-lg">
            Powerslide Drift · Charging Nitro
          </div>
        )}
      </div>

      {/* Menu Overlay: 3-Level Track Progression Selector */}
      {telemetry.phase === 'menu' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="max-w-2xl w-full bg-slate-950/95 border border-white/15 rounded-2xl p-6 sm:p-7 shadow-2xl">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
              <div>
                <p className="text-xs font-semibold tracking-wider text-sky-400 mb-1">
                  World-Space Grand Prix · 3-Lap Championship
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
                  Select Circuit
                </h2>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono-hud text-slate-200">
                <div className="flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-400" />
                  <span className="text-slate-400">Coins</span>
                  <span className="font-bold text-amber-300">{saveData.coins.toLocaleString()}</span>
                </div>
                <span className="text-slate-600">·</span>
                <div className="flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-sky-400" />
                  <span className="text-slate-400">Best</span>
                  <span className="font-bold text-white">{saveData.bestScore.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {/* 3 Selectable Track Level Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
              {LEVEL_LIST.map((lvl) => {
                const isUnlocked = saveData.unlockedLevels.includes(lvl.id);
                const selected = telemetry.levelId === lvl.id && isUnlocked;
                const unlockCost = LEVEL_UNLOCK_COST[lvl.id];
                const canAffordUnlock = !isUnlocked && saveData.coins >= unlockCost;

                return (
                  <div
                    key={lvl.id}
                    className={`rounded-xl p-4 border transition-colors flex flex-col justify-between ${
                      selected
                        ? 'bg-sky-950/65 border-sky-400 text-white shadow-md'
                        : isUnlocked
                        ? 'bg-slate-900/75 border-white/10 text-slate-300 hover:bg-slate-900 hover:border-white/25'
                        : 'bg-slate-900/50 border-white/10 text-slate-400'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() => isUnlocked && onSelectLevel(lvl.id)}
                      className={`text-left w-full flex-1 flex flex-col justify-between ${
                        isUnlocked ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <span className="font-mono-hud text-slate-400 flex items-center gap-1">
                            {!isUnlocked && <Lock className="w-3 h-3 text-amber-400" />}
                            Level {lvl.id}
                          </span>
                          <span className={`font-semibold ${DIFFICULTY_TEXT_COLOR[lvl.difficulty]}`}>
                            {lvl.difficulty}
                          </span>
                        </div>
                        <div className="font-display text-lg font-bold text-white leading-snug mb-1">
                          {lvl.name}
                        </div>
                        <div className="text-[11px] font-medium text-sky-300 mb-2">
                          {lvl.subtitle}
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {lvl.description}
                      </p>
                    </button>

                    {!isUnlocked && (
                      <div className="mt-3 pt-2.5 border-t border-white/10">
                        {canAffordUnlock ? (
                          <button
                            type="button"
                            onClick={() => onUnlockLevelWithCoins(lvl.id)}
                            className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Coins className="w-3.5 h-3.5" />
                            <span>Unlock ({unlockCost} Coins)</span>
                          </button>
                        ) : (
                          <div className="text-[11px] text-slate-400 font-medium text-center">
                            Finish Level {lvl.id - 1} or {unlockCost} Coins
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-300 bg-slate-900/80 border border-white/10 rounded-xl p-3.5 mb-5">
              <div>
                <span className="text-slate-400 block mb-0.5">Steer</span>
                <span className="font-semibold text-white">A / D or Arrows</span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">Gas / Brake</span>
                <span className="font-semibold text-white">W / S or Up / Down</span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">Drift</span>
                <span className="font-semibold text-white">Steer + Tap Brake</span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">Nitro / Cam</span>
                <span className="font-semibold text-white">Spacebar / C</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onStartRace}
              className="w-full py-3.5 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-lg font-bold tracking-wide transition-colors cursor-pointer shadow-lg"
            >
              Start Level {telemetry.levelId}: {telemetry.levelName}
            </button>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {telemetry.phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="max-w-sm w-full bg-slate-950/95 border border-white/15 rounded-2xl p-6 shadow-2xl text-center">
            <h2 className="font-display text-3xl font-bold text-white mb-2">Race Paused</h2>
            <p className="text-xs text-slate-400 mb-6">
              Level {telemetry.levelId}: {telemetry.levelName} · Lap {telemetry.lap} / {telemetry.totalLaps}
            </p>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full py-3 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-base transition-colors cursor-pointer"
              >
                Resume Race
              </button>
              <button
                type="button"
                onClick={onStartRace}
                className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restart Race</span>
              </button>
              <button
                type="button"
                onClick={onReturnToMenu}
                className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                <span>Level Select</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Podium Overlay */}
      {telemetry.phase === 'finished' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="max-w-md w-full bg-slate-950/95 border border-white/15 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold mb-1">
              <Flag className="w-4 h-4" />
              <span>Level {telemetry.levelId} · {telemetry.levelName}</span>
            </div>
            <h2 className="font-display text-3xl font-bold text-white mb-1">
              Finished {telemetry.position}{ordinal(telemetry.position)} Place
            </h2>
            <p className="text-xs text-slate-400 font-mono-hud mb-3">
              Total Time: {formatMs(telemetry.totalTimeMs)}
              {telemetry.bestLapMs ? ` · Best Lap: ${formatMs(telemetry.bestLapMs)}` : ''}
            </p>

            {/* Race Rewards Summary */}
            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <div className="bg-slate-900/80 border border-white/10 rounded-xl px-3.5 py-2 flex items-center justify-between">
                <span className="text-xs text-slate-400">Coins Earned</span>
                <span className="font-mono-hud text-sm font-bold text-amber-300 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  +{rewardAdClaimed ? lastRaceCoins * 2 : lastRaceCoins}
                </span>
              </div>
              <div className="bg-slate-900/80 border border-white/10 rounded-xl px-3.5 py-2 flex items-center justify-between">
                <span className="text-xs text-slate-400">Race Score</span>
                <span className="font-mono-hud text-sm font-bold text-sky-300">
                  {lastRaceScore.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 mb-4">
              {telemetry.standings.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between px-3.5 py-2 rounded-xl border text-sm ${
                    s.isPlayer
                      ? 'bg-sky-950/60 border-sky-400/50 text-white font-bold'
                      : 'bg-slate-900/70 border-white/10 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-hud w-5 text-slate-400">#{s.rank}</span>
                    <span
                      className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                      style={{ backgroundColor: s.colorHex }}
                    />
                    <span>{s.name}</span>
                  </div>
                  <span className="font-mono-hud text-xs text-slate-400">
                    {s.finishTimeMs ? formatMs(s.finishTimeMs) : `Lap ${s.lap}`}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2.5">
              {/* Optional Rewarded Ad Button: 2x Coins */}
              {lastRaceCoins > 0 && (
                <button
                  type="button"
                  disabled={rewardAdClaimed || rewardAdLoading}
                  onClick={onWatchRewardedAd}
                  className={`w-full py-3 px-4 rounded-xl font-display font-bold text-sm tracking-wide transition-colors flex items-center justify-center gap-2 ${
                    rewardAdClaimed
                      ? 'bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 cursor-default'
                      : rewardAdLoading
                      ? 'bg-amber-900/60 border border-amber-400/30 text-amber-200 cursor-wait'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer shadow-md'
                  }`}
                >
                  <Tv className="w-4 h-4" />
                  <span>
                    {rewardAdClaimed
                      ? `2x Coins Claimed (+${lastRaceCoins} Bonus)`
                      : rewardAdLoading
                      ? 'Loading Ad...'
                      : `2x Coins (Watch Ad)`}
                  </span>
                </button>
              )}

              {telemetry.levelId < 3 && (
                <button
                  type="button"
                  onClick={onNextLevel}
                  className="w-full py-3.5 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-lg font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>Next Level</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onStartRace}
                  className={`py-3 px-4 rounded-xl font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                    telemetry.levelId === 3
                      ? 'col-span-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-base'
                      : 'bg-slate-800 hover:bg-slate-700 text-white'
                  }`}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Race Again</span>
                </button>

                <button
                  type="button"
                  onClick={onReturnToMenu}
                  className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-slate-200 font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Level Select</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Controls & Speedometer Row */}
      {isPlaying && (
        <div className="relative z-10 flex items-end justify-between gap-4">
          {/* Bottom-Left: Touch Steering Pads + Brake [S] Pedal */}
          <div className="pointer-events-auto flex items-end gap-2.5">
            <button
              type="button"
              {...holdHandlers('steerLeft')}
              className={`h-14 w-14 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                inputState.steerLeft
                  ? 'bg-sky-500 border-sky-300 text-slate-950'
                  : 'bg-slate-950/80 border-white/15 text-slate-200 hover:bg-slate-900'
              }`}
              aria-label="Steer Left (A / Left Arrow)"
              title="Steer Left (A / Left Arrow)"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <button
              type="button"
              {...holdHandlers('steerRight')}
              className={`h-14 w-14 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                inputState.steerRight
                  ? 'bg-sky-500 border-sky-300 text-slate-950'
                  : 'bg-slate-950/80 border-white/15 text-slate-200 hover:bg-slate-900'
              }`}
              aria-label="Steer Right (D / Right Arrow)"
              title="Steer Right (D / Right Arrow)"
            >
              <ChevronRight className="w-6 h-6" />
            </button>

            <button
              type="button"
              {...holdHandlers('brake')}
              className={`h-14 px-5 rounded-xl border font-display font-bold text-sm tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                inputState.brake
                  ? 'bg-rose-600 border-rose-300 text-white'
                  : 'bg-slate-950/85 border-rose-500/40 text-rose-300 hover:bg-slate-900'
              }`}
            >
              Brake [S]
            </button>
          </div>

          {/* Bottom-Right: Speedometer + Nitro Bar + Accelerate [W] & Nitro [SPACE] */}
          <div className="pointer-events-auto flex flex-col items-end gap-2.5">
            <div className="bg-slate-950/85 border border-white/15 rounded-xl px-4 py-2.5 shadow-lg min-w-[230px]">
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-bold italic text-white leading-none font-mono-hud">
                    {String(telemetry.speedKmh).padStart(3, '0')}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">KM/H</span>
                </div>
                <div className="font-display text-lg font-bold text-amber-400 font-mono-hud">
                  G{telemetry.gear}
                </div>
              </div>

              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-transform duration-75 origin-left"
                  style={{ transform: `scaleX(${Math.max(0.05, telemetry.rpmRatio)})` }}
                />
              </div>

              <div className="mt-2 flex items-center gap-2">
                <span className="text-[10px] font-bold tracking-wide text-sky-400">Nitro</span>
                <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-transform duration-75 origin-left ${
                      telemetry.isBoosting ? 'bg-cyan-300' : 'bg-sky-500'
                    }`}
                    style={{ transform: `scaleX(${Math.max(0, telemetry.nitro / 100)})` }}
                  />
                </div>
                <span className="text-[10px] font-mono-hud text-slate-300 w-8 text-right">
                  {Math.round(telemetry.nitro)}%
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                {...holdHandlers('nitro')}
                className={`h-14 px-4 rounded-xl border font-display font-bold text-sm tracking-wide flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  telemetry.isBoosting || inputState.nitro
                    ? 'bg-sky-400 border-white text-slate-950'
                    : 'bg-slate-950/85 border-sky-400/50 text-sky-300 hover:bg-slate-900'
                }`}
              >
                <Zap className="w-4 h-4" />
                <span>Nitro [SPACE]</span>
              </button>

              <button
                type="button"
                {...holdHandlers('accelerate')}
                className={`h-14 px-5 rounded-xl border font-display font-bold text-sm tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  inputState.accelerate
                    ? 'bg-emerald-500 border-emerald-200 text-slate-950'
                    : 'bg-slate-950/85 border-emerald-500/45 text-emerald-300 hover:bg-slate-900'
                }`}
              >
                Accelerate [W]
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
