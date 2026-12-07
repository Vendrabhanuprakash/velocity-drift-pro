import { useCallback, useEffect, useRef, useState } from 'react';
import { RACER_CONFIGS, RacingEngine } from './game/engine';
import { HudOverlay, LEVEL_UNLOCK_COST } from './components/HudOverlay';
import { MinimapHandle } from './components/Minimap';
import {
  DEFAULT_SAVE_DATA,
  isSystemAudioEnabled,
  loadCloudSaveData,
  notifyFirstFrameReady,
  notifyGameReady,
  PlayablesSaveData,
  requestInterstitialAdSafe,
  requestRewardedAdSafe,
  saveCloudData,
  sendHighScore,
  subscribeAudioEnabledChange,
  subscribePauseResume,
} from './ytPlayables';
import {
  HudTelemetry,
  InputState,
  LevelId,
  MinimapRacerPoint,
  ScreenTagProjection,
} from './types/racing';

const INITIAL_TELEMETRY: HudTelemetry = {
  levelId: 1,
  levelName: 'Coastal Breeze',
  levelDifficulty: 'Easy',
  trackLengthKm: 1.9,
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.15,
  nitro: 75,
  isBoosting: false,
  isDrifting: false,
  driftScore: 0,
  isOffTrack: false,
  isRespawning: false,
  respawnTimer: 0,
  sharpTurnAlert: null,
  lap: 1,
  totalLaps: 3,
  position: 6,
  totalRacers: 6,
  lapTimeMs: 0,
  bestLapMs: null,
  totalTimeMs: 0,
  countdownValue: 3,
  phase: 'menu',
  cameraMode: 'chase',
  audioMuted: false,
  standings: [],
};

const INITIAL_INPUT: InputState = {
  accelerate: false,
  brake: false,
  steerLeft: false,
  steerRight: false,
  nitro: false,
};

const AI_RACERS = RACER_CONFIGS.filter((r) => !r.isPlayer);

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);
  const minimapRef = useRef<MinimapHandle | null>(null);

  const tagElRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tagRankRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [inputState, setInputState] = useState<InputState>(INITIAL_INPUT);
  const [trackOutline, setTrackOutline] = useState<{
    points: Array<{ x: number; z: number }>;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    finishLine: { x: number; z: number; heading: number };
  } | null>(null);

  const [saveData, setSaveData] = useState<PlayablesSaveData>(DEFAULT_SAVE_DATA);
  const saveDataRef = useRef<PlayablesSaveData>(DEFAULT_SAVE_DATA);
  const [saveLoaded, setSaveLoaded] = useState(false);
  const saveLoadedRef = useRef(false);
  const [engineReady, setEngineReady] = useState(false);

  const [lastRaceCoins, setLastRaceCoins] = useState(0);
  const [lastRaceScore, setLastRaceScore] = useState(0);
  const [rewardAdClaimed, setRewardAdClaimed] = useState(false);
  const [rewardAdLoading, setRewardAdLoading] = useState(false);
  const raceFinishHandledRef = useRef(false);

  const inputRef = useRef<InputState>({ ...INITIAL_INPUT });

  const updateSaveData = useCallback((next: PlayablesSaveData, persist = true) => {
    saveDataRef.current = next;
    setSaveData(next);
    if (persist && saveLoadedRef.current) {
      void saveCloudData(next);
    }
  }, []);

  const applyInput = useCallback((partial: Partial<InputState>) => {
    const next = { ...inputRef.current, ...partial };
    inputRef.current = next;
    setInputState(next);
    engineRef.current?.setInput(partial);
  }, []);

  const handleSelectLevel = useCallback((levelId: LevelId) => {
    if (!saveDataRef.current.unlockedLevels.includes(levelId)) return;
    const engine = engineRef.current;
    if (!engine) return;
    engine.setLevel(levelId);
    setTrackOutline(engine.getTrackOutline());
  }, []);

  const handleUnlockLevelWithCoins = useCallback(
    (levelId: LevelId) => {
      const current = saveDataRef.current;
      if (current.unlockedLevels.includes(levelId)) return;
      const cost = LEVEL_UNLOCK_COST[levelId];
      if (current.coins < cost) return;

      const nextSave: PlayablesSaveData = {
        ...current,
        coins: current.coins - cost,
        unlockedLevels: [...current.unlockedLevels, levelId].sort((a, b) => a - b) as LevelId[],
      };
      updateSaveData(nextSave, true);

      const engine = engineRef.current;
      if (engine) {
        engine.setLevel(levelId);
        setTrackOutline(engine.getTrackOutline());
      }
    },
    [updateSaveData]
  );

  const handleStartRace = useCallback(() => {
    raceFinishHandledRef.current = false;
    setRewardAdClaimed(false);
    setRewardAdLoading(false);
    engineRef.current?.startRace();
  }, []);

  const handleNextLevel = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const nextId = Math.min(3, telemetry.levelId + 1) as LevelId;
    if (!saveDataRef.current.unlockedLevels.includes(nextId)) return;
    raceFinishHandledRef.current = false;
    setRewardAdClaimed(false);
    setRewardAdLoading(false);
    engine.setLevel(nextId);
    setTrackOutline(engine.getTrackOutline());
    engine.startRace(nextId);
  }, [telemetry.levelId]);

  const handleReturnToMenu = useCallback(() => {
    raceFinishHandledRef.current = false;
    setRewardAdClaimed(false);
    setRewardAdLoading(false);
    engineRef.current?.returnToMenu();
  }, []);

  const handleWatchRewardedAd = useCallback(async () => {
    if (rewardAdClaimed || rewardAdLoading || lastRaceCoins <= 0) return;
    setRewardAdLoading(true);
    const engine = engineRef.current;
    engine?.audio.suspend();
    try {
      await requestRewardedAdSafe('double_coins_reward', () => {
        const current = saveDataRef.current;
        const nextSave: PlayablesSaveData = {
          ...current,
          coins: current.coins + lastRaceCoins,
        };
        updateSaveData(nextSave, true);
        setRewardAdClaimed(true);
      });
    } finally {
      setRewardAdLoading(false);
      if (isSystemAudioEnabled()) {
        engine?.audio.resume();
      }
    }
  }, [lastRaceCoins, rewardAdClaimed, rewardAdLoading, updateSaveData]);

  // Boot 3D Engine, load cloud save BEFORE any save, and subscribe to Playables Audio + Pause/Resume
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let cancelled = false;
    const initialMuted = !isSystemAudioEnabled();

    const engine = new RacingEngine(container, {
      initialMuted,
      onFirstFrame: () => {
        notifyFirstFrameReady();
      },
      onTelemetry: (t) => setTelemetry(t),
      onMinimap: (pts: MinimapRacerPoint[]) => {
        minimapRef.current?.drawRacers(pts);
      },
      onTags: (tags: ScreenTagProjection[]) => {
        for (const tag of tags) {
          const el = tagElRefs.current[tag.id];
          if (!el) continue;
          if (!tag.visible) {
            el.style.opacity = '0';
            continue;
          }
          const scale = Math.max(0.75, Math.min(1.05, 1.12 - tag.distance / 180));
          el.style.opacity = '1';
          el.style.transform = `translate3d(${tag.screenX}px, ${tag.screenY}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
          const rankSpan = tagRankRefs.current[tag.id];
          if (rankSpan) {
            rankSpan.textContent = `#${tag.rank}`;
          }
        }
      },
    });

    engineRef.current = engine;
    setTrackOutline(engine.getTrackOutline());
    setEngineReady(true);

    // Load cloud save strictly before any save call is permitted
    void loadCloudSaveData().then((loaded) => {
      if (cancelled) return;
      saveDataRef.current = loaded;
      saveLoadedRef.current = true;
      setSaveData(loaded);
      setSaveLoaded(true);
    });

    const unsubAudio = subscribeAudioEnabledChange((enabled) => {
      engineRef.current?.setSystemMuted(!enabled);
    });

    const unsubPauseResume = subscribePauseResume(
      () => {
        engineRef.current?.pauseFromSystem();
        if (saveLoadedRef.current) {
          void saveCloudData(saveDataRef.current);
        }
      },
      () => {
        engineRef.current?.resumeFromSystem();
      }
    );

    return () => {
      cancelled = true;
      unsubAudio();
      unsubPauseResume();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Signal gameReady() ONLY after Level Select menu is completely loaded and interactive
  useEffect(() => {
    if (engineReady && saveLoaded && telemetry.phase === 'menu') {
      notifyGameReady();
    }
  }, [engineReady, saveLoaded, telemetry.phase]);

  // Handle Race Finish: reward coins, unlock next level, save cloud data, submit score, request interstitial ad
  useEffect(() => {
    if (telemetry.phase !== 'finished') {
      if (telemetry.phase === 'racing' || telemetry.phase === 'countdown') {
        raceFinishHandledRef.current = false;
      }
      return;
    }

    if (raceFinishHandledRef.current) return;
    raceFinishHandledRef.current = true;

    const earnedCoins =
      Math.max(1, 7 - telemetry.position) * 50 + Math.round(telemetry.driftScore * 0.15);
    const timeBonus = Math.max(0, Math.round((180000 - telemetry.totalTimeMs) / 50));
    const raceScore = Math.max(1, 7 - telemetry.position) * 500 + telemetry.driftScore + timeBonus;

    setLastRaceCoins(earnedCoins);
    setLastRaceScore(raceScore);
    setRewardAdClaimed(false);

    const current = saveDataRef.current;
    const nextUnlockedSet = new Set<LevelId>(current.unlockedLevels);
    if (telemetry.levelId < 3) {
      nextUnlockedSet.add((telemetry.levelId + 1) as LevelId);
    }
    const unlockedLevels = Array.from(nextUnlockedSet).sort((a, b) => a - b) as LevelId[];

    const nextSave: PlayablesSaveData = {
      unlockedLevels,
      coins: current.coins + earnedCoins,
      bestScore: Math.max(current.bestScore, raceScore),
    };

    updateSaveData(nextSave, true);
    void sendHighScore(nextSave.bestScore);

    // Interstitial ad on race podium/results screen
    const engine = engineRef.current;
    engine?.audio.suspend();
    void requestInterstitialAdSafe().finally(() => {
      if (isSystemAudioEnabled()) {
        engine?.audio.resume();
      }
    });
  }, [
    telemetry.phase,
    telemetry.position,
    telemetry.driftScore,
    telemetry.totalTimeMs,
    telemetry.levelId,
    updateSaveData,
  ]);

  useEffect(() => {
    const mapKeyToInput = (code: string, key: string): keyof InputState | null => {
      if (code === 'KeyW' || code === 'ArrowUp' || key === 'w' || key === 'W') return 'accelerate';
      if (code === 'KeyS' || code === 'ArrowDown' || key === 's' || key === 'S') return 'brake';
      if (code === 'KeyA' || code === 'ArrowLeft' || key === 'a' || key === 'A') return 'steerLeft';
      if (code === 'KeyD' || code === 'ArrowRight' || key === 'd' || key === 'D') return 'steerRight';
      if (code === 'Space') return 'nitro';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const mapped = mapKeyToInput(e.code, e.key);
      if (mapped) {
        e.preventDefault();
        if (!inputRef.current[mapped]) {
          applyInput({ [mapped]: true });
        }
        return;
      }

      if (e.repeat) return;

      if (e.code === 'KeyC' || e.key === 'c' || e.key === 'C') {
        engineRef.current?.toggleCameraMode();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        engineRef.current?.togglePause();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = mapKeyToInput(e.code, e.key);
      if (mapped) {
        e.preventDefault();
        if (inputRef.current[mapped]) {
          applyInput({ [mapped]: false });
        }
      }
    };

    const onBlur = () => {
      applyInput({ ...INITIAL_INPUT });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [applyInput]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-slate-950">
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {telemetry.phase !== 'menu' && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {AI_RACERS.map((ai) => (
            <div
              key={ai.id}
              ref={(el) => {
                tagElRefs.current[ai.id] = el;
              }}
              style={{ opacity: 0, left: 0, top: 0 }}
              className="absolute flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-950/80 border border-white/20 text-[11px] font-semibold text-white shadow-md whitespace-nowrap"
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                style={{ backgroundColor: ai.colorHex }}
              />
              <span
                ref={(el) => {
                  tagRankRefs.current[ai.id] = el;
                }}
                className="font-mono-hud text-amber-300 font-bold"
              >
                #1
              </span>
              <span>{ai.name}</span>
            </div>
          ))}
        </div>
      )}

      <HudOverlay
        telemetry={telemetry}
        inputState={inputState}
        saveData={saveData}
        lastRaceCoins={lastRaceCoins}
        lastRaceScore={lastRaceScore}
        rewardAdClaimed={rewardAdClaimed}
        rewardAdLoading={rewardAdLoading}
        trackOutline={trackOutline}
        minimapRef={minimapRef}
        onSelectLevel={handleSelectLevel}
        onUnlockLevelWithCoins={handleUnlockLevelWithCoins}
        onStartRace={handleStartRace}
        onNextLevel={handleNextLevel}
        onReturnToMenu={handleReturnToMenu}
        onTogglePause={() => engineRef.current?.togglePause()}
        onToggleCamera={() => engineRef.current?.toggleCameraMode()}
        onToggleMute={() => engineRef.current?.toggleAudioMute()}
        onWatchRewardedAd={handleWatchRewardedAd}
        onInputChange={applyInput}
      />
    </main>
  );
}
